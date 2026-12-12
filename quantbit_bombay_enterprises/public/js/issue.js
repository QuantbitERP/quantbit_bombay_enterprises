// Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
// For license information, please see license.txt

frappe.ui.form.on("Issue", {
	customer: function (frm) {
		if (!frm.doc.customer) {
			frm.set_value("custom_customer_contact_person", "");
			frm.set_value("custom_contact_no", "");
			return;
		}

		const selected_customer = frm.doc.customer;
		frappe.call({
			method: "quantbit_bombay_enterprises.public.python.issue.get_customer_contact_details",
			args: {
				customer: selected_customer,
			},
			callback: function (r) {
				if (frm.doc.customer !== selected_customer) return;
				const data = r.message || {};
				frm.set_value("custom_customer_contact_person", data.contact_person || "");
				frm.set_value("custom_contact_no", data.contact_no || "");
			},
		});
	},

	refresh: function (frm) {
		if (frm.doc.status !== "Closed") {
			frm.add_custom_button(
				__("Quotation"),
				function () {
					frappe.model.open_mapped_doc({
						method: "quantbit_bombay_enterprises.public.python.issue.make_quotation",
						frm: frm,
					});
				},
				__("Create")
			);

			frm.add_custom_button(
				__("Material Inward"),
				function () {
					frappe.model.open_mapped_doc({
						method: "quantbit_bombay_enterprises.public.python.issue.make_material_inward",
						frm: frm,
					});
				},
				__("Create")
			);
		}
	},
});
