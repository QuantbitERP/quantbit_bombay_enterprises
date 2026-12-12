# Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.mapper import get_mapped_doc


def get_dashboard_data(data=None):
	if not data:
		data = frappe._dict()

	transactions = data.get("transactions", [])

	quotation_found = any("Quotation" in group.get("items", []) for group in transactions)
	material_inward_found = any("Material Inward" in group.get("items", []) for group in transactions)

	if not quotation_found or not material_inward_found:
		tx_group = None
		for group in transactions:
			if group.get("label") in ["Transactions", _("Transactions")]:
				tx_group = group
				break
		if not tx_group:
			tx_group = {"label": _("Transactions"), "items": []}
			transactions.append(tx_group)

		if not quotation_found:
			tx_group["items"].append("Quotation")
		if not material_inward_found:
			tx_group["items"].append("Material Inward")

	data["transactions"] = transactions

	if not data.get("non_standard_fieldnames"):
		data["non_standard_fieldnames"] = {}

	data["non_standard_fieldnames"]["Quotation"] = "custom_issue"
	data["non_standard_fieldnames"]["Material Inward"] = "issue"

	return data


@frappe.whitelist()
def make_quotation(source_name, target_doc=None):
	def set_missing_values(source, target):
		target.quotation_to = "Customer"
		if source.customer:
			target.party_name = source.customer
			target.customer_name = source.customer_name
		target.custom_issue = source.name
		if source.company:
			target.company = source.company

	doclist = get_mapped_doc(
		"Issue",
		source_name,
		{
			"Issue": {
				"doctype": "Quotation",
				"field_map": {
					"name": "custom_issue",
					"customer": "party_name",
					"customer_name": "customer_name",
					"company": "company",
				},
			}
		},
		target_doc,
		set_missing_values,
	)
	return doclist


@frappe.whitelist()
def make_material_inward(source_name, target_doc=None):
	def set_missing_values(source, target):
		target.party_type = "Customer"
		if source.customer:
			target.customer = source.customer
			target.customer_name = source.customer_name
		target.issue = source.name
		if source.company:
			target.company = source.company
		target.customer_contact_person = source.get("custom_customer_contact_person") or ""
		target.contact_no = source.get("custom_contact_no") or ""
		if source.customer and (not target.customer_contact_person or not target.contact_no):
			details = get_party_contact_details("Customer", source.customer)
			if not target.customer_contact_person:
				target.customer_contact_person = details["contact_person"]
			if not target.contact_no:
				target.contact_no = details["contact_no"]

	doclist = get_mapped_doc(
		"Issue",
		source_name,
		{
			"Issue": {
				"doctype": "Material Inward",
				"field_map": {
					"name": "issue",
					"customer": "customer",
					"customer_name": "customer_name",
					"company": "company",
				},
			}
		},
		target_doc,
		set_missing_values,
	)
	return doclist


@frappe.whitelist()
def get_party_contact_details(party_type: str = "Customer", party: str | None = None):
	"""Return the primary/first linked contact person name and contact number for a Customer or Supplier."""
	if party_type not in ("Customer", "Supplier") or not party:
		return {"contact_person": "", "contact_no": ""}

	primary_field = "customer_primary_contact" if party_type == "Customer" else "supplier_primary_contact"
	contact_name = frappe.db.get_value(party_type, party, primary_field)
	if not contact_name or not frappe.db.exists("Contact", contact_name):
		contact_name = frappe.db.sql(
			"""
			SELECT c.name
			FROM `tabContact` c
			INNER JOIN `tabDynamic Link` dl
				ON dl.parent = c.name
				AND dl.parenttype = 'Contact'
				AND dl.link_doctype = %s
				AND dl.link_name = %s
			ORDER BY c.is_primary_contact DESC, c.creation ASC
			LIMIT 1
			""",
			(party_type, party),
		)
		contact_name = contact_name[0][0] if contact_name else None

	contact_person = ""
	contact_no = ""

	if contact_name:
		contact = frappe.db.get_value(
			"Contact",
			contact_name,
			["full_name", "first_name", "middle_name", "last_name", "mobile_no", "phone"],
			as_dict=True,
		)
		if contact:
			contact_person = (
				contact.full_name
				or " ".join(p for p in [contact.first_name, contact.middle_name, contact.last_name] if p)
				or contact_name
			)
			contact_no = contact.mobile_no or contact.phone or ""

			if not contact_no:
				phone_row = frappe.db.sql(
					"""
					SELECT phone
					FROM `tabContact Phone`
					WHERE parent = %s AND parenttype = 'Contact' AND IFNULL(phone, '') != ''
					ORDER BY is_primary_mobile_no DESC, is_primary_phone DESC, idx ASC
					LIMIT 1
					""",
					(contact_name,),
				)
				if phone_row:
					contact_no = phone_row[0][0] or ""

	if not contact_no:
		contact_no = frappe.db.get_value(party_type, party, "mobile_no") or ""

	return {
		"contact_person": contact_person,
		"contact_no": contact_no,
	}


@frappe.whitelist()
def get_customer_contact_details(customer: str | None = None):
	"""Return the primary/first linked contact person name and contact number for a Customer."""
	return get_party_contact_details("Customer", customer)
