// Copyright (c) 2026, Quantbit Technologies Pvt. Ltd. and contributors
// For license information, please see license.txt

frappe.query_reports["Cheque Details Report"] = {
	filters: [
		{
			fieldname: "company",
			label: __("Company"),
			fieldtype: "Link",
			options: "Company",
			default: frappe.defaults.get_user_default("Company"),
			reqd: 1,
		},
		{
			fieldname: "from_date",
			label: __("From Date"),
			fieldtype: "Date",
			default: frappe.datetime.month_start(),
			reqd: 1,
		},
		{
			fieldname: "to_date",
			label: __("To Date"),
			fieldtype: "Date",
			default: frappe.datetime.get_today(),
			reqd: 1,
		},
		{
			fieldname: "customer_name",
			label: __("Customer Name"),
			fieldtype: "Link",
			options: "Customer"
		},

		{
			fieldname: "bank_condition",
			label: __("Bank Condition"),
			fieldtype: "Select",
			options: "Equal To\nNot Equal To",
			default: "Equal To",
		},
		{
			// the company bank account (is_company_account = 1) where cheques are deposited
			fieldname: "bank_account",
			label: __("Bank Name"),
			fieldtype: "Link",
			options: "Bank",
			// get_query: function () {
			// 	return {
			// 		filters: {
			// 			is_company_account: 1,
			// 			company: frappe.query_report.get_filter_value("company"),
			// 		},
			// 	};
			// },
		},
		{
			fieldname: "bank_account_name",
			label: __("Bank Account Name"),
			fieldtype: "Link",
			options: "Bank Account",
			get_query: function () {
				return {
					filters: {
						is_company_account: 1,
					}
				};
			},
		},
	],
};
