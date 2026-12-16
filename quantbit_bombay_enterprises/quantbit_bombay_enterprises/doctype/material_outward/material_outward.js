// Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
// For license information, please see license.txt

frappe.ui.form.on("Material Outward", {
	setup: function(frm) {
		frm.set_query("against_document", function() {
			let filters = {
				docstatus: ["<", 2]
			};
			if (frm.doc.party_type) {
				filters["party_type"] = frm.doc.party_type;
			}
			if (frm.doc.party_type === "Customer" && frm.doc.customer) {
				filters["customer"] = frm.doc.customer;
			} else if (frm.doc.party_type === "Supplier" && frm.doc.supplier) {
				filters["supplier"] = frm.doc.supplier;
			}
			if (frm.doc.company) {
				filters["company"] = frm.doc.company;
			}
			return { filters: filters };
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
			frm.add_custom_button(__("Material Inward"), function() {
				frappe.model.open_mapped_doc({
					method: "quantbit_bombay_enterprises.quantbit_bombay_enterprises.doctype.material_outward.material_outward.make_material_inward",
					frm: frm
				});
			});
		}
	},

	party_type: function(frm) {
		if (frm.__syncing_against_document) return;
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
		if (!frm.__syncing_against_document && frm.doc.party_type === "Customer") {
			fetch_party_contact_details(frm, "Customer", frm.doc.customer);
		}
	},

	supplier: function(frm) {
		if (!frm.doc.supplier) {
			frm.set_value("supplier_name", "");
		}
		if (!frm.__syncing_against_document && frm.doc.party_type === "Supplier") {
			fetch_party_contact_details(frm, "Supplier", frm.doc.supplier);
		}
	},

	against_document: function(frm) {
		if (!frm.doc.against_document) {
			frm.set_value("party_receipt_no", "");
			return;
		}

		frappe.call({
			method: "quantbit_bombay_enterprises.quantbit_bombay_enterprises.doctype.material_outward.material_outward.get_inward_details",
			args: {
				inward_name: frm.doc.against_document
			},
			callback: function(r) {
				if (r && r.message) {
					let data = r.message;
					frm.__syncing_against_document = true;
					const updates = [];
					if (data.party_type) {
						updates.push(frm.set_value("party_type", data.party_type));
					}
					if (data.party_type === "Customer" && data.customer) {
						updates.push(frm.set_value("customer", data.customer));
						updates.push(frm.set_value("customer_name", data.customer_name || ""));
					} else if (data.party_type === "Supplier" && data.supplier) {
						updates.push(frm.set_value("supplier", data.supplier));
						updates.push(frm.set_value("supplier_name", data.supplier_name || ""));
					}
					if (data.company && !frm.doc.company) {
						updates.push(frm.set_value("company", data.company));
					}

					updates.push(frm.set_value("party_receipt_no", data.party_receipt_no || ""));
					updates.push(frm.set_value("customer_contact_person", data.customer_contact_person || ""));
					updates.push(frm.set_value("contact_no", data.contact_no || ""));
					Promise.all(updates).finally(() => {
						frm.__syncing_against_document = false;
					});

					frm.clear_table("items");
					(data.items || []).forEach(function(item) {
						let row = frm.add_child("items");
						row.item = item.item;
						row.item_name = item.item_name;
						row.description = item.description;
						row.uom = item.uom;
						row.quantity = item.quantity;
						row.part_number = item.part_number;
						row.inward_item = item.inward_item;
					});
					frm.refresh_field("items");
					calculate_total_quantity(frm);
				}
			}
		});
	}
});

frappe.ui.form.on("Material Outword Item", {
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
