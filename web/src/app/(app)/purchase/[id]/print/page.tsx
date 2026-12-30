import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canViewFull, COMPANY, docPo, formatIn } from "@/lib/format";
import { getMe } from "@/lib/supabase/me";
import { db } from "@/lib/supabase/server";
import { PrintButton } from "./PrintButton";

function formatDmy(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return String(iso);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export default async function PrintPurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, supabase] = await Promise.all([params, db()]);
  const poId = Number(id);

  const [me, poRes, linesRes] = await Promise.all([
    getMe(),
    supabase.from("v_purchase_orders").select("*").eq("id", poId).single(),
    supabase.from("v_purchase_lines").select("*").eq("po_id", poId).order("id"),
  ]);

  if (!me) redirect("/login");
  if (!canViewFull(me.role)) redirect(`/purchase/${poId}`);

  const po = poRes.data;
  if (!po) notFound();

  const lines = linesRes.data ?? [];
  const poCode = docPo(po.id, po.po_number);
  const paperLines = lines.filter(
    (l) =>
      l.paper_id !== null &&
      l.paper_bf !== null &&
      l.paper_gsm !== null &&
      l.paper_width_inch !== null
  );
  const looseLines = lines.filter((l) => l.loose_material_id !== null);

  // Build Reel Size (inch) x Grade (BF/GSM) matrix matching PCI/RMO/26-27/047
  const gradeMap = new Map<
    string,
    { key: string; bf: number; gsm: number; label: string; totalKg: number; totalReels: number }
  >();
  const widthSet = new Set<number>();
  const cellReels = new Map<string, number>();

  for (const l of paperLines) {
    const bf = Number(l.paper_bf);
    const gsm = Number(l.paper_gsm);
    const width = Number(l.paper_width_inch);
    const gKey = `${bf}-${gsm}`;
    if (!gradeMap.has(gKey)) {
      gradeMap.set(gKey, {
        key: gKey,
        bf,
        gsm,
        label: `${bf}BF/${gsm}GSM`,
        totalKg: 0,
        totalReels: 0,
      });
    }
    const g = gradeMap.get(gKey)!;
    g.totalKg += Number(l.qty || 0);
    g.totalReels += Number(l.reels || 0);

    widthSet.add(width);
    const cKey = `${width}|${gKey}`;
    cellReels.set(cKey, (cellReels.get(cKey) ?? 0) + Number(l.reels || 0));
  }

  const grades = [...gradeMap.values()].sort((a, b) =>
    a.bf !== b.bf ? a.bf - b.bf : a.gsm - b.gsm
  );
  const widths = [...widthSet].sort((a, b) => a - b);
  const totalPaperKg = grades.reduce((s, g) => s + g.totalKg, 0);
  const totalTon = Math.round((totalPaperKg / 1000) * 100) / 100;

  const uniqueGsms = [...new Set(grades.map((g) => `${g.gsm}GSM`))];
  const subjectText =
    grades.length > 0
      ? uniqueGsms.length > 1
        ? `Purchase Order For ${uniqueGsms.slice(0, -1).join(", ")} And ${
            uniqueGsms[uniqueGsms.length - 1]
          }.`
        : `Purchase Order For ${uniqueGsms[0]}.`
      : `Purchase Order For Raw Materials.`;

  const addressLines = (po.supplier_address || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const signatory = po.approved_by_name
    ? `Mr. ${po.approved_by_name}`
    : COMPANY.defaultSignatory;

  return (
    <div className="min-h-dvh bg-stone-200 px-3 py-4 print:bg-white print:p-0">
      <div className="mx-auto mb-3 flex max-w-[780px] items-center justify-between gap-2 print:hidden">
        <Link
          href={`/purchase/${po.id}`}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {poCode}
        </Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-[780px] rounded-xl bg-white px-6 py-7 text-stone-950 shadow-md sm:px-10 sm:py-9 print:max-w-none print:rounded-none print:shadow-none">
        {/* Top Letterhead */}
        <div className="text-center">
          <p className="text-lg font-bold text-red-600 underline decoration-red-600 underline-offset-4">
            Purchase Order
          </p>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-black sm:text-3xl">
            {COMPANY.name}
          </h1>
          <p className="mt-1 text-xs font-semibold text-stone-800">
            {COMPANY.address} M- {COMPANY.phones}
          </p>
          <p className="text-xs font-semibold text-stone-800">
            E-mail:- {COMPANY.email}
          </p>
          <hr className="mt-2 border-t-2 border-black" />
        </div>

        {/* PO Number & Date */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-black sm:text-sm">
          <p>P.O No. : {poCode}</p>
          <p>Dated: {formatDmy(po.created_at)}</p>
        </div>

        {/* Supplier Block */}
        <div className="mt-4 text-xs leading-5 text-black sm:text-sm">
          <p className="font-bold">To,</p>
          <p className="font-bold">{po.supplier_name}</p>
          {addressLines.map((line, i) => (
            <p key={i} className="font-semibold">
              {line}
            </p>
          ))}
          {po.supplier_phone ? <p className="font-semibold">M- {po.supplier_phone}</p> : null}
          {po.supplier_email ? <p className="font-semibold">{po.supplier_email}</p> : null}
        </div>

        {/* Subject & Salutation */}
        <p className="mt-4 text-xs font-bold text-black underline underline-offset-2 sm:text-sm">
          Sub: {subjectText}
        </p>
        <p className="mt-3 text-xs font-bold text-black sm:text-sm">Dear Sir,</p>
        <p className="mt-2 text-xs font-bold text-black sm:text-sm">
          Please find below the items for the order:-
        </p>

        {/* Matrix Table for Kraft Paper Reels */}
        {paperLines.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse border-2 border-black text-center text-xs sm:text-sm">
              <thead>
                <tr>
                  <th className="border border-black px-2 py-2 font-bold text-black">
                    REEL SIZE IN INCH
                  </th>
                  {grades.map((g) => (
                    <th
                      key={g.key}
                      className="border border-black px-2 py-2 font-bold text-red-600"
                    >
                      {g.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {widths.map((w) => (
                  <tr key={w}>
                    <td className="border border-black px-2 py-1 font-bold text-black">
                      {formatIn(w)}&quot;
                    </td>
                    {grades.map((g) => {
                      const cnt = cellReels.get(`${w}|${g.key}`) ?? 0;
                      return (
                        <td
                          key={g.key}
                          className="border border-black px-2 py-1 font-medium text-black"
                        >
                          {cnt > 0 ? cnt : "-"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="border-t-2 border-black">
                  <td className="border border-black px-2 py-1.5 font-bold italic text-black">
                    Total Qty. :
                  </td>
                  {grades.map((g) => {
                    const ton = Math.round((g.totalKg / 1000) * 100) / 100;
                    return (
                      <td
                        key={g.key}
                        className="border border-black px-2 py-1.5 font-bold text-black"
                      >
                        {formatIn(ton)} Ton
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>

            <p className="mt-3 text-xs font-bold text-black sm:text-sm">
              Total quantity = {formatIn(totalTon)} TONNE
            </p>
          </div>
        ) : null}

        {/* Standard Table for Loose Materials (if any) */}
        {looseLines.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse border-2 border-black text-left text-xs sm:text-sm">
              <thead>
                <tr>
                  <th className="border border-black px-2.5 py-1.5 font-bold text-black">
                    #
                  </th>
                  <th className="border border-black px-2.5 py-1.5 font-bold text-black">
                    MATERIAL DESCRIPTION
                  </th>
                  <th className="border border-black px-2.5 py-1.5 text-right font-bold text-black">
                    QUANTITY
                  </th>
                </tr>
              </thead>
              <tbody>
                {looseLines.map((l, idx) => (
                  <tr key={l.id}>
                    <td className="border border-black px-2.5 py-1.5">{idx + 1}</td>
                    <td className="border border-black px-2.5 py-1.5 font-semibold">
                      {l.material_name}
                    </td>
                    <td className="border border-black px-2.5 py-1.5 text-right font-bold">
                      {formatIn(l.qty)} {l.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* GST & Signatory */}
        <p className="mt-4 text-xs font-bold text-black sm:text-sm">
          PLEASE NOTE OUR GST No:- {COMPANY.gstNo}
        </p>

        <div className="mt-6 text-xs font-bold leading-5 text-black sm:text-sm">
          <p>Thanking You.</p>
          <p>{signatory},</p>
          <p>{COMPANY.name}</p>
          <p>{COMPANY.city}.</p>
        </div>
      </article>
    </div>
  );
}
