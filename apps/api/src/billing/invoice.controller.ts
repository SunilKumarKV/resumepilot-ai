import {
  Controller, Get, Header, Inject, NotFoundException, Param, ParseUUIDPipe, Req, StreamableFile, UseGuards,
} from "@nestjs/common";
import PDFDocument from "pdfkit";
import { productionBillingVisibility } from "./production-billing.js";
import { SessionGuard, type SessionRequest } from "../accounts/session.service.js";
import { DatabaseService } from "../database/database.module.js";

const date = (value: Date) => value.toISOString().slice(0, 10);

@Controller("billing/invoices")
@UseGuards(SessionGuard)
export class InvoiceController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "private, no-store")
  async list(@Req() { candidate }: SessionRequest) {
    const production = process.env.NODE_ENV === "production";
    return this.db.billingInvoice.findMany({
      where: { payment: { subscription: { userId: candidate.id, ...productionBillingVisibility(production) } }, ...(production && { sandbox: false }) },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 30,
      select: { id: true, paymentId: true, periodEnd: true, sandbox: true },
    });
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  async download(@Req() { candidate }: SessionRequest, @Param("id", ParseUUIDPipe) id: string) {
    const production = process.env.NODE_ENV === "production";
    const invoice = await this.db.billingInvoice.findUnique({
      where: { id, payment: { subscription: { userId: candidate.id, ...productionBillingVisibility(production) } }, ...(production && { sandbox: false }) },
    });
    if (!invoice) throw new NotFoundException("Invoice not found.");
    const doc = new PDFDocument({ size: "A4", margin: 60, info: { Title: "ResumePilot AI subscription invoice" } });
    const file = new StreamableFile(doc, { type: "application/pdf", disposition: 'attachment; filename="resumepilot-invoice.pdf"' });
    doc.fillColor("#173b2e").fontSize(24).text("ResumePilot AI");
    doc.moveDown().fillColor("#000000").fontSize(18).text(invoice.sandbox ? "SANDBOX - Test subscription invoice" : "Subscription invoice");
    doc.moveDown().fontSize(12).text(`Reference: ${invoice.id}`);
    doc.text(`Recorded payment: ${date(invoice.issuedAt)} UTC`);
    if (invoice.periodStart) doc.text(`Period start: ${date(invoice.periodStart)} UTC`);
    doc.text(`Paid coverage ends: ${date(invoice.periodEnd)} UTC`);
    doc.moveDown().text(`Amount paid: ${invoice.amount} minor units (${invoice.currency})`);
    doc.moveDown().text("Tax calculation is not implemented. Use the provider-issued invoice for tax information.");
    doc.end();
    return file;
  }
}
