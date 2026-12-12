// Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
// For license information, please see license.txt

frappe.ui.form.on("Material Inward", {
	setup: function(frm) {
		frm.set_query("sales_order", function() {
			return {
				filters: [
					["Sales Order", "customer", "=", frm.doc.customer || ""],
					["Sales Order", "status", "!=", "Completed"],
					["Sales Order", "docstatus", "=", 1]
				]
			};
		});
	},

	onload: function(frm) {
		if (frm.is_new() && !frm.doc.company) {
			let default_company = frappe.defaults.get_user_default("Company") || frappe.defaults.get_default("company");
			if (default_company) {
				frm.set_value("company", default_company);
			}
		}
		if (frm.is_new() && !frm.doc.party_type) {
			frm.set_value("party_type", "Customer");
		}
	},

	refresh: function(frm) {
		calculate_total_quantity(frm);

		if (!frm.is_new() && frm.doc.docstatus !== 2) {
			frm.add_custom_button(__("Material Outward"), function() {
				frappe.model.open_mapped_doc({
					method: "quantbit_bombay_enterprises.quantbit_bombay_enterprises.doctype.material_inward.material_inward.make_material_outward",
					frm: frm
				});
			});
		}
	},

	party_type: function(frm) {
		if (frm.doc.party_type === "Customer") {
			frm.set_value("supplier", "");
			frm.set_value("supplier_name", "");
			fetch_party_contact_details(frm, "Customer", frm.doc.customer);
		} else if (frm.doc.party_type === "Supplier") {
			frm.set_value("customer", "");
			frm.set_value("customer_name", "");
			fetch_party_contact_details(frm, "Supplier", frm.doc.supplier);
		}
	},

	customer: function(frm) {
		if (!frm.doc.customer) {
			frm.set_value("customer_name", "");
		}
		if (frm.doc.party_type === "Customer") {
			fetch_party_contact_details(frm, "Customer", frm.doc.customer);
		}
	},

	supplier: function(frm) {
		if (!frm.doc.supplier) {
			frm.set_value("supplier_name", "");
		}
		if (frm.doc.party_type === "Supplier") {
			fetch_party_contact_details(frm, "Supplier", frm.doc.supplier);
		}
	},

	sales_order: function(frm) {
		if (frm.doc.sales_order) {
			frappe.db.get_value("Sales Order", frm.doc.sales_order, "transaction_date", function(r) {
				if (r && r.transaction_date) {
					frm.set_value("sale_order_date", r.transaction_date);
				}
			});
		} else {
			frm.set_value("sale_order_date", "");
		}
	}
});

frappe.ui.form.on("Material Inward Item", {
	item: function(frm, cdt, cdn) {
		let row = locals[cdt][cdn];
		if (row.item) {
			frappe.db.get_value("Item", row.item, ["item_name", "description", "stock_uom"], function(r) {
				if (r) {
					frappe.model.set_value(cdt, cdn, "item_name", r.item_name || "");
					frappe.model.set_value(cdt, cdn, "description", r.description || "");
					frappe.model.set_value(cdt, cdn, "uom", r.stock_uom || "");
				}
			});
		}
	},

	quantity: function(frm, cdt, cdn) {
		calculate_total_quantity(frm);
	},

	items_remove: function(frm) {
		calculate_total_quantity(frm);
	}
});

function calculate_total_quantity(frm) {
	let total = 0.0;
	(frm.doc.items || []).forEach(function(row) {
		total += flt(row.quantity);
	});
	frm.set_value("total_quantity", total);
}

function fetch_party_contact_details(frm, party_type, party) {
	if (!party) {
		frm.set_value("customer_contact_person", "");
		frm.set_value("contact_no", "");
		return;
	}

	const party_field = party_type === "Customer" ? "customer" : "supplier";
	frappe.call({
		method: "quantbit_bombay_enterprises.public.python.issue.get_party_contact_details",
		args: {
			party_type: party_type,
			party: party
		},
		callback: function(r) {
			if (frm.doc.party_type !== party_type || frm.doc[party_field] !== party) return;
			const data = r.message || {};
			frm.set_value("customer_contact_person", data.contact_person || "");
			frm.set_value("contact_no", data.contact_no || "");
		}
	});
}
