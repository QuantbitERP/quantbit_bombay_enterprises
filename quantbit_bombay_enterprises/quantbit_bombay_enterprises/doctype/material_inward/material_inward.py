# Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.model.mapper import get_mapped_doc
from frappe.utils import flt
from quantbit_bombay_enterprises.public.python.issue import get_party_contact_details


class MaterialInward(Document):
	def validate(self):
		self.validate_party()
		self.validate_sales_order()
		self.validate_items()

	def validate_party(self):
		if not self.party_type:
			self.party_type = "Customer"

		if self.party_type == "Customer":
			if not self.customer:
				frappe.throw(_("Customer is mandatory when Party Type is Customer"))
			self.customer_name = frappe.db.get_value("Customer", self.customer, "customer_name")
			self.supplier = None
			self.supplier_name = None
		elif self.party_type == "Supplier":
			if not self.supplier:
				frappe.throw(_("Supplier is mandatory when Party Type is Supplier"))
			self.supplier_name = frappe.db.get_value("Supplier", self.supplier, "supplier_name")
			self.customer = None
			self.customer_name = None

	def validate_sales_order(self):
		if self.party_type == "Customer" and self.sales_order:
			so = frappe.db.get_value(
				"Sales Order",
				self.sales_order,
				["status", "transaction_date"],
				as_dict=True
			)
			if so:
				if so.status == "Completed":
					frappe.throw(_("Sales Order {0} cannot be selected because its status is Completed").format(
						self.sales_order
					))
				if not self.sale_order_date:
					self.sale_order_date = so.transaction_date

	def validate_items(self):
		if not self.items:
			frappe.throw(_("Please add at least one item in the Items table"))

		total_qty = 0.0
		for row in self.items:
			if not row.item:
				frappe.throw(_("Row #{0}: Item is required").format(row.idx))
			if flt(row.quantity) <= 0:
				frappe.throw(_("Row #{0}: Quantity must be greater than 0 for Item {1}").format(row.idx, row.item))

			if not row.item_name or not row.uom:
				item_doc = frappe.db.get_value(
					"Item",
					row.item,
					["item_name", "stock_uom", "description"],
					as_dict=True
				)
				if item_doc:
					if not row.item_name:
						row.item_name = item_doc.item_name
					if not row.uom:
						row.uom = item_doc.stock_uom
					if not row.description:
						row.description = item_doc.description

			total_qty += flt(row.quantity)

		self.total_quantity = total_qty


@frappe.whitelist()
def make_material_outward(source_name, target_doc=None):
	"""Map a Material Inward document and its items into a new Material Outward document."""
	def set_missing_values(source, target):
		target.against_document = source.name
		target.posting_date = frappe.utils.today()
		if not target.remarks:
			target.remarks = source.remarks
		target.customer_contact_person = source.get("customer_contact_person") or ""
		target.contact_no = source.get("contact_no") or ""
		party = source.customer if source.party_type == "Customer" else source.supplier
		if party and (not target.customer_contact_person or not target.contact_no):
			details = get_party_contact_details(source.party_type or "Customer", party)
			if not target.customer_contact_person:
				target.customer_contact_person = details["contact_person"]
			if not target.contact_no:
				target.contact_no = details["contact_no"]

		total_qty = 0.0
		for item in target.items:
			total_qty += flt(item.quantity)
		target.total_quantity = total_qty

	return get_mapped_doc(
		"Material Inward",
		source_name,
		{
			"Material Inward": {
				"doctype": "Material Outward",
				"field_map": {
					"name": "against_document",
					"company": "company",
					"party_type": "party_type",
					"customer": "customer",
					"customer_name": "customer_name",
					"supplier": "supplier",
					"supplier_name": "supplier_name",
					"party_receipt_no": "party_receipt_no",
					"remarks": "remarks",
				},
			},
			"Material Inward Item": {
				"doctype": "Material Outword Item",
				"field_map": {
					"item": "item",
					"item_name": "item_name",
					"description": "description",
					"uom": "uom",
					"quantity": "quantity",
					"part_number": "part_number",
					"name": "inward_item",
				},
			},
		},
		target_doc,
		set_missing_values,
	)
