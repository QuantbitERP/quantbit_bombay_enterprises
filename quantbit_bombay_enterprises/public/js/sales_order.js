const STOCK_METHOD =
    "quantbit_bombay_enterprises.quantbit_bombay_enterprises.public.python.sales_order.get_warehouse_stock_on_date";
const TRADEX_STOCK_METHOD =
    "quantbit_tradex.public.python.sales_order.get_warehouse_stock_on_date";


frappe.ui.form.on("Sales Order", {
    setup(frm) {
        // Override upstream custom_view_stock_balance handler with a responsive grid layout.
        frappe.ui.form.off("Sales Order", "custom_view_stock_balance");
        frappe.ui.form.on("Sales Order", {
            custom_view_stock_balance(frm) {
                show_stock_balance_dialog(frm);
            }
        });
    },

    refresh(frm) {
        if (!frm.is_new() && frm.doc.docstatus !== 2 && frm.doc.status !== "Completed") {
            frm.add_custom_button(
                __("Material Inward"),
                function () {
                    frappe.model.open_mapped_doc({
                        method: "quantbit_bombay_enterprises.public.python.sales_order.make_material_inward",
                        frm: frm,
                    });
                },
                __("Create")
            );
        }
    },

    transaction_date(frm) {
        refresh_open_row_preview(frm);
    },

    company(frm) {
        refresh_open_row_preview(frm);
    },
    onload(frm) {
        if (!frm.is_new()) return;
        const row = (frm.doc.items || []).find(r => r.prevdoc_docname);

        if (row && !frm.doc.custom_transporter) {
            frappe.db.get_value('Quotation', row.prevdoc_docname, [
                'custom_transporter_', 'custom_gst_transporter_id', 'custom_transporter_name',
                'custom_driver', 'custom_driver_name', 'custom_transport_receipt_no',
                'custom_vehicle_no', 'custom_distance_in_km', 'custom_no_of_packaging',
                'custom_mode_of_transport', 'custom_gst_vehicle_type', 'custom_remark'
            ]).then(({ message: q }) => {
                if (!q) return;
                frm.set_value({
                    custom_transporter: q.custom_transporter_,
                    custom_gst_transporter_id: q.custom_gst_transporter_id,
                    custom_transporter_name: q.custom_transporter_name,
                    custom_driver: q.custom_driver,
                    custom_driver_name: q.custom_driver_name,
                    custom_transport_receipt_no: q.custom_transport_receipt_no,
                    custom_vehicle_no: q.custom_vehicle_no,
                    custom_distance_in_km: q.custom_distance_in_km,
                    custom_no_of_packages: q.custom_no_of_packaging,
                    custom_mode__of_transport: q.custom_mode_of_transport,
                    custom_gst_vehicle_type: q.custom_gst_vehicle_type,
                    custom_remark: q.custom_remark
                });
            });
        }

        // only for new Sales Orders whose sales team is still empty
        if ((frm.doc.sales_team || []).length) return;

        // find the source Quotation from the item rows
        const quotation = (frm.doc.items || [])
            .map(r => r.prevdoc_docname)
            .find(name => name);
        if (!quotation) return;

        frappe.db.get_value('Quotation', quotation, [
            'custom_sales_person_name',
            'custom_contact_no',
            'custom_email_id'
        ]).then(r => {
            const q = r.message;
            if (!q || !q.custom_sales_person_name) return;

            const row = frm.add_child('sales_team');
            row.sales_person = q.custom_sales_person_name;
            row.contact_no = q.custom_contact_no;
            row.custom_email_id = q.custom_email_id;
            row.allocated_percentage = 100;

            frm.refresh_field('sales_team');
        });
    } 

});


frappe.ui.form.on("Sales Order Item", {
    form_render(frm, cdt, cdn) {
        render_stock_preview(frm, cdt, cdn);
    },

    item_code(frm, cdt, cdn) {
        const grid_row =
            frm.fields_dict.items?.grid?.grid_rows_by_docname?.[cdn];

        if (grid_row && !grid_row.grid_form) {
            grid_row.toggle_view(true);
        }

        frappe.after_ajax(() => {
            render_stock_preview(frm, cdt, cdn);
        });
    },

    qty(frm, cdt, cdn) {
        render_stock_preview(frm, cdt, cdn);
    }
});


function refresh_open_row_preview(frm) {
    const grid = frm.fields_dict.items?.grid;

    if (!grid?.grid_rows) return;

    for (const grid_row of grid.grid_rows) {
        if (
            grid_row.grid_form &&
            grid_row.grid_form.$wrapper.is(":visible")
        ) {
            render_stock_preview(
                frm,
                grid_row.doc.doctype,
                grid_row.doc.name
            );
        }
    }
}


function render_stock_preview(frm, cdt, cdn) {
    const row = locals[cdt]?.[cdn];

    if (!row) return;

    const grid = frm.fields_dict.items?.grid;
    const grid_row = grid?.grid_rows_by_docname?.[cdn];

    if (!grid_row?.grid_form) return;

    const fields = grid_row.grid_form.fields_dict;

    const section = fields.custom_section_break_jawly;

    if (section?.collapse) {
        section.collapse(false);
    }

    const html_field = fields.custom_html_preview;

    if (!html_field?.$wrapper) return;

    if (!row.item_code) {
        html_field.$wrapper.html(`
            <div class="text-muted" style="padding:8px">
                Select an Item to view stock.
            </div>
        `);
        return;
    }

    const target_date =
        frm.doc.transaction_date || frappe.datetime.get_today();

    const company = frm.doc.company;

    if (!company) {
        html_field.$wrapper.html(`
            <div class="text-muted" style="padding:8px">
                Please select a Company.
            </div>
        `);
        return;
    }

    html_field.$wrapper.html(`
        <div class="text-muted" style="padding:8px">
            <i class="fa fa-spinner fa-spin"></i>
            Loading warehouse stock...
        </div>
    `);

    frappe.call({
        method: STOCK_METHOD,

        args: {
            item_code: row.item_code,
            posting_date: target_date,
            company: company
        },

        callback(r) {
            const current_row = locals[cdt]?.[cdn];

            // Ignore stale responses if the item or form filters changed.
            if (
                !current_row ||
                current_row.item_code !== row.item_code ||
                frm.doc.company !== company ||
                (frm.doc.transaction_date || frappe.datetime.get_today())
                    !== target_date
            ) {
                return;
            }

            if (r.exc) {
                html_field.$wrapper.html(`
                    <div class="text-danger" style="padding:8px">
                        Unable to load stock. Check the server error log.
                    </div>
                `);
                return;
            }

            const data = r.message || [];

            if (!data.length) {
                html_field.$wrapper.html(`
                    <div class="text-muted" style="padding:8px">
                        No positive warehouse balance found for
                        <strong>
                            ${frappe.utils.escape_html(current_row.item_code)}
                        </strong>
                        on ${frappe.utils.escape_html(target_date)}.
                    </div>
                `);
                return;
            }

            // Current Sales Order Item quantity
            const required_qty = flt(current_row.qty);

            let rows_html = "";

            data.forEach(item => {
                const available_qty = flt(item.available_qty);

                // Yellow: stock is less than required quantity.
                // Green: stock meets or exceeds required quantity.
                const row_style = available_qty < required_qty
                    ? "background-color:#fff3cd;color:#856404;"
                    : "background-color:#d4edda;color:#155724;";

                rows_html += `
                    <tr style="${row_style}">
                        <td style="
                            padding:8px 10px;
                            border-bottom:1px solid var(--border-color);
                        ">
                            ${frappe.utils.escape_html(item.warehouse)}
                        </td>

                        <td style="
                            padding:8px 10px;
                            text-align:right;
                            border-bottom:1px solid var(--border-color);
                            font-weight:600;
                        ">
                            ${format_number(available_qty, null, 2)}
                        </td>
                    </tr>
                `;
            });

            html_field.$wrapper.html(`
                <div style="
                    border:1px solid var(--border-color);
                    border-radius:6px;
                    overflow:hidden;
                    margin:8px 0;
                ">
                    <table class="table table-sm" style="
                        width:100%;
                        margin:0;
                        font-size:12px;
                    ">
                        <thead>
                            <tr>
                                <th style="padding:8px 10px">
                                    Warehouse
                                </th>

                                <th style="
                                    padding:8px 10px;
                                    text-align:right;
                                ">
                                    Available Qty
                                </th>
                            </tr>
                        </thead>

                        <tbody>
                            ${rows_html}
                        </tbody>
                    </table>
                </div>
            `);
        }
    });
}


function show_stock_balance_dialog(frm) {
    const company = frm.doc.company;
    const posting_date = frappe.datetime.get_today();

    if (!company) {
        frappe.msgprint(__("Please select a Company."));
        return;
    }

    const required_items = {};

    (frm.doc.items || []).forEach((row) => {
        if (!row.item_code) return;

        if (!required_items[row.item_code]) {
            required_items[row.item_code] = {
                item_code: row.item_code,
                required_qty: 0
            };
        }

        required_items[row.item_code].required_qty += flt(row.qty);
    });

    const items = Object.values(required_items);

    if (!items.length) {
        frappe.msgprint(__("Please add at least one item."));
        return;
    }

    const dialog = new frappe.ui.Dialog({
        title: __("Warehouse Stock Balance"),
        size: "extra-large",
        fields: [
            {
                fieldtype: "HTML",
                fieldname: "stock_html"
            }
        ],
        primary_action_label: __("Close"),
        primary_action() {
            dialog.hide();
        }
    });

    dialog.show();

    dialog.$wrapper.find(".modal-dialog").css({
        "max-width": "96vw",
        "width": "96vw"
    });

    const wrapper = dialog.fields_dict.stock_html.$wrapper;

    wrapper.html(`
        <div class="text-muted" style="padding:15px">
            <i class="fa fa-spinner fa-spin"></i>
            Loading warehouse stock...
        </div>
    `);

    const requests = items.map((item) => {
        return new Promise((resolve) => {
            frappe.call({
                method: TRADEX_STOCK_METHOD,
                args: {
                    item_code: item.item_code,
                    posting_date: posting_date,
                    company: company
                },
                callback(r) {
                    resolve({
                        item_code: item.item_code,
                        required_qty: item.required_qty,
                        warehouses: r.message || [],
                        error: !!r.exc
                    });
                },
                error() {
                    resolve({
                        item_code: item.item_code,
                        required_qty: item.required_qty,
                        warehouses: [],
                        error: true
                    });
                }
            });
        });
    });

    Promise.all(requests).then((results) => {
        if (
            frm.doc.company !== company ||
            frappe.datetime.get_today() !== posting_date
        ) {
            dialog.hide();
            return;
        }

        const cards = results.map((item) => {
            let rows_html = "";

            if (item.error) {
                rows_html = `
                    <tr>
                        <td colspan="4" style="padding:8px;color:#b91c1c">
                            Unable to load stock for
                            ${frappe.utils.escape_html(item.item_code)}.
                            Please check the server error log.
                        </td>
                    </tr>
                `;
            } else if (!item.warehouses.length) {
                rows_html = `
                    <tr>
                        <td colspan="4" class="text-muted" style="padding:8px">
                            No positive warehouse balance found.
                        </td>
                    </tr>
                `;
            } else {
                item.warehouses.forEach((warehouse) => {
                    const available_qty = flt(warehouse.available_qty);
                    const row_style = available_qty < item.required_qty
                        ? "background-color:#fff3cd;color:#856404;"
                        : "background-color:#d4edda;color:#155724;";

                    rows_html += `
                        <tr style="${row_style}">
                            <td style="padding:6px 6px;word-break:break-word;
                                border-bottom:1px solid var(--border-color)">
                                ${frappe.utils.escape_html(warehouse.warehouse)}
                            </td>
                            <td style="padding:6px 6px;text-align:right;white-space:nowrap;
                                border-bottom:1px solid var(--border-color)">
                                ${format_number(flt(warehouse.balance_qty), null, 2)}
                            </td>
                            <td style="padding:6px 6px;text-align:right;white-space:nowrap;
                                border-bottom:1px solid var(--border-color)">
                                ${format_number(flt(warehouse.pick_qty), null, 2)}
                            </td>
                            <td style="padding:6px 6px;text-align:right;font-weight:600;white-space:nowrap;
                                border-bottom:1px solid var(--border-color)">
                                ${format_number(available_qty, null, 2)}
                            </td>
                        </tr>
                    `;
                });
            }

            return `
                <div style="border:1px solid var(--border-color);
                    border-radius:6px;overflow:hidden;min-width:0">
                    <div style="padding:8px 10px;
                        background:var(--control-bg);font-weight:600;
                        word-break:break-word">
                        ${frappe.utils.escape_html(item.item_code)}
                        <span class="text-muted" style="font-weight:normal">
                            — Required Qty:
                            ${format_number(item.required_qty, null, 2)}
                        </span>
                    </div>
                    <div style="overflow-x:auto">
                        <table class="table table-sm"
                            style="width:100%;margin:0;font-size:12px">
                            <thead>
                                <tr>
                                    <th style="padding:6px 6px">Warehouse</th>
                                    <th style="padding:6px 6px;text-align:right;white-space:nowrap">Balance</th>
                                    <th style="padding:6px 6px;text-align:right;white-space:nowrap">Open Pick</th>
                                    <th style="padding:6px 6px;text-align:right;white-space:nowrap">Available</th>
                                </tr>
                            </thead>
                            <tbody>${rows_html}</tbody>
                        </table>
                    </div>
                </div>
            `;
        });

        wrapper.html(`
            <div>
                <p class="text-muted">
                    Stock as of ${frappe.utils.escape_html(posting_date)}
                </p>
                <div style="
                    display:grid;
                    grid-template-columns:repeat(auto-fill, minmax(min(280px, 100%), 1fr));
                    gap:10px;
                    align-items:start;
                ">
                    ${cards.join("")}
                </div>
                <div class="text-muted" style="font-size:11px;padding:8px 0 0">
                    <span style="color:#856404">Yellow:</span>
                    Stock is less than required quantity.
                    &nbsp;
                    <span style="color:#155724">Green:</span>
                    Stock meets or exceeds required quantity.
                </div>
            </div>
        `);
    });
}

