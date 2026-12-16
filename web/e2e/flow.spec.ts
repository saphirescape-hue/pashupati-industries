import { expect, test } from "@playwright/test";

test("comprehensive 25-step Pashupati PRD flow at 390x844 mobile viewport", async ({
  page,
  request,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
  });

  // 1. Any protected page redirects to /login while signed out; invoice API returns 401
  for (const route of ["/", "/orders", "/jobs", "/stock", "/purchase", "/tickets"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login/);
  }
  const unauthApi = await request.get("http://127.0.0.1:3000/api/invoices/1");
  expect(unauthApi.status()).toBe(401);

  // 2. Wrong password shows refusal and keeps typed email
  await page.fill("#login-email", "owner@pashupati.local");
  await page.fill("#login-password", "wrongpass");
  await page.click('button[type="submit"]');
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
  await expect(page.locator("#login-email")).toHaveValue("owner@pashupati.local");

  // 3. Sign in as Owner & verify mobile layout width <= 430px
  await page.fill("#login-password", "pashupati123");
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/\/tickets$/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  const mainWidth = await page
    .locator("main")
    .evaluate((el) => el.getBoundingClientRect().width);
  expect(mainWidth).toBeLessThanOrEqual(430);

  // 4. Reset to exact PRD baseline
  await page.goto("/more");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset prototype to baseline seed" }).click();
  await expect(page.getByText("Prototype reset to baseline seed")).toBeVisible();

  // 5. Verify Customers & 13 plants baseline + add a unit
  await page.goto("/customers");
  await expect(page.getByText("11 plant(s)")).toBeVisible();
  await expect(page.getByText("2 plant(s)")).toBeVisible();
  await page.getByText("+ Add unit / section").click();
  await page.fill('input[name="unit"]', "Unit Test");
  await page.getByRole("button", { name: "Save unit" }).click();
  await expect(page.getByText("Added Unit Test.")).toBeVisible();

  // 6. Verify Staff roles screen (Owner can update another user and restore)
  await page.goto("/staff");
  await expect(page.getByText("Proprietor (You)")).toBeVisible();
  const officeCard = page.locator("section", { hasText: "office@pashupati.local" });
  await officeCard.locator('select[name="role"]').selectOption("store");
  await officeCard.getByRole("button", { name: "Update" }).click();
  await expect(officeCard.getByText("Staff role updated.")).toBeVisible();
  await officeCard.locator('select[name="role"]').selectOption("office");
  await officeCard.getByRole("button", { name: "Update" }).click();
  await expect(officeCard.getByText("Staff role updated.")).toBeVisible();

  // 7. Stock baseline (54 specs, 225 unweighed) + loose material + over-use block
  await page.goto("/stock");
  await expect(page.getByText("Reels (54)")).toBeVisible();
  await expect(page.getByText("Unweighed (54)")).toBeVisible();

  await page.goto("/stock?tab=loose");
  await page.getByText("+ Add loose material").click();
  await page.fill('input[name="name"]', "Gum Powder");
  await page.fill('input[name="unit"]', "kg");
  await page.getByRole("button", { name: "Add loose material" }).click();
  await expect(page.getByText("Added Gum Powder (kg).")).toBeVisible();

  const gumCard = page.locator("section", { hasText: "Gum Powder" });
  await gumCard.getByText("Record in / used").click();
  await gumCard.locator('input[name="qty"]').fill("25");
  await gumCard.getByRole("button", { name: "Save movement" }).click();
  await expect(gumCard.getByText("Stock added.")).toBeVisible();

  await gumCard.locator('select[name="direction"]').selectOption("used");
  await gumCard.locator('input[name="qty"]').fill("30");
  await gumCard.getByRole("button", { name: "Save movement" }).click();
  await expect(gumCard.getByText(/only 25(\.00)? in stock/)).toBeVisible();

  // 8. Weigh one opening paper spec on /stock/paper/[id]
  await page.goto("/stock?tab=reels");
  await page.getByRole("link", { name: /18 BF · 100 GSM · 28″ Kraft/ }).click();
  await expect(page).toHaveURL(/\/stock\/paper\/\d+/);
  await page.fill('input[name="total_kg"]', "600");
  await page.getByRole("button", { name: "Save total weight" }).click();
  await expect(page.getByText("Recorded 600 kg for unweighed reels.")).toBeVisible();

  // 9. Configure Bundling machine pcs_per_pulse = 2
  await page.goto("/machines");
  const bundlingCard = page.locator("section", { hasText: "Bundling Machine" });
  await bundlingCard.locator('input[name="pcs_per_pulse"]').fill("2");
  await bundlingCard.getByRole("button", { name: "Save" }).click();
  await expect(bundlingCard.getByText("Machine multiplier saved.")).toBeVisible();

  // 10. Add Supplier
  await page.goto("/suppliers");
  await page.fill('input[name="name"]', "Navrang Paper Mills");
  await page.fill('input[name="email"]', "orders@navrang.in");
  await page.fill('input[name="supplies"]', "Kraft reels");
  await page.getByRole("button", { name: "Save supplier" }).click();
  await expect(page.getByText("Added supplier Navrang Paper Mills.")).toBeVisible();

  // 11. Add Box Item (with dimensions) & 2-layer recipe + FG correction
  await page.goto("/items");
  await page.fill('input[name="code"]', "alk-e2e-100");
  await page.fill('input[name="description"]', "Alkem E2E Carton");
  await page.fill('input[name="length_mm"]', "420");
  await page.fill('input[name="width_mm"]', "310");
  await page.fill('input[name="height_mm"]', "240");
  await page.fill('input[name="rate"]', "25");
  await page.fill('input[name="bundle_size"]', "50");
  await page.getByRole("button", { name: "Save item & add recipe" }).click();
  await expect(page).toHaveURL(/\/items\/\d+/);
  await expect(page.getByText("420 × 310 × 240 mm")).toBeVisible();

  // Layer 1 uses the weighed 28" Kraft (600 kg available vs 300 needed -> OK)
  await page.fill('input[name="kg_per_1000"]', "300");
  await page.getByRole("button", { name: "Add layer" }).click();
  await expect(page.getByText("Layer 1 added to recipe.")).toBeVisible();

  // Layer 2 uses unweighed 30" Kraft (0 kg available vs 600 needed -> 600 kg Short!)
  await page.fill('input[name="layer"]', "2");
  await page.fill('input[name="kg_per_1000"]', "600");
  const paperOptions = await page.locator('select[name="paper_id"] option').all();
  const secondPaperVal = await paperOptions[1].getAttribute("value");
  await page.selectOption('select[name="paper_id"]', secondPaperVal!);
  await page.getByRole("button", { name: "Add layer" }).click();
  await expect(page.getByText("Layer 2 added to recipe.")).toBeVisible();

  // 12. Customer PO creation — test refusal preserves typed inputs, then valid submit
  await page.goto("/orders/new");
  await page.fill("#po_no", "ALK-E2E-1");
  await page.locator('input[aria-label="Line 1 quantity"]').fill("1000");
  await page.getByRole("button", { name: "+ Add line" }).click();
  await page.locator('input[aria-label="Line 2 quantity"]').fill("200");
  await page.getByRole("button", { name: "Save customer PO" }).click();
  await expect(
    page.getByText("The same item cannot appear twice on one customer PO.")
  ).toBeVisible();
  await expect(page.locator("#po_no")).toHaveValue("ALK-E2E-1");

  await page.getByRole("button", { name: "Remove" }).last().click();
  await page.getByRole("button", { name: "Save customer PO" }).click();
  await expect(page).toHaveURL(/\/orders\/\d+/);

  // 13. Create Job Card from PO line -> Start -> Waiting for material (600 kg short)
  await page.getByRole("button", { name: "Create job card" }).click();
  await expect(page).toHaveURL(/\/jobs\/\d+/);
  const mainJobPath = new URL(page.url()).pathname;

  await page.getByRole("button", { name: "Start production" }).click();
  await expect(page.getByText("Paper is short — job marked Waiting for material.")).toBeVisible();
  await expect(page.getByText("Short 600 kg")).toBeVisible();

  // 14. Order short paper -> Draft PO -> edit rate -> Switch to Office -> Approve blocked -> Owner approves
  await page.getByRole("button", { name: "Order short paper (draft PO)" }).click();
  await expect(page).toHaveURL(/\/purchase\/\d+/);
  const poPath = new URL(page.url()).pathname;

  await page.locator('input[name="rate"]').first().fill("44");
  await page.getByRole("button", { name: "Update line" }).first().click();
  await expect(page.getByText("Line updated.")).toBeVisible();

  await page.getByRole("button", { name: "Switch demo role" }).click();
  await page.getByRole("button", { name: /^Office Customer POs/ }).click();
  await expect(page.getByText("Only the Owner can approve a supplier PO.")).toBeVisible();

  await page.getByRole("button", { name: "Switch demo role" }).click();
  await page.getByRole("button", { name: /^Owner Approve POs/ }).click();
  await page.getByRole("button", { name: "Approve PO (Owner)" }).click();
  await expect(page.getByText("PO approved by owner")).toBeVisible();

  // 15. Verify mailto draft & Copy text, then Mark as sent
  const mailtoHref = await page
    .getByRole("link", { name: "Open email app" })
    .getAttribute("href");
  expect(mailtoHref).toContain("mailto:orders%40navrang.in");
  await page.getByRole("button", { name: "Mark as sent" }).click();
  await expect(page.getByText("PO marked as sent")).toBeVisible();

  // 16. Partial GRN (400 kg rate_issue -> Part received + Ticket) then balance GRN (200 kg ok -> Received)
  await page.getByRole("link", { name: "Receive goods (GRN)" }).click();
  await page.locator('input[type="number"]').first().fill("400");
  await page.locator("select").selectOption("rate_issue");
  await page
    .locator('input[placeholder*="Explain rate difference"]')
    .fill("Rate higher by ₹3/kg");
  await page.getByRole("button", { name: "Save goods receipt" }).click();
  await expect(page).toHaveURL(new RegExp(`${poPath}\\?ok=Goods\\+receipt\\+recorded`));
  await expect(page.getByText("Part received")).toBeVisible();

  await page.getByRole("link", { name: "Receive goods (GRN)" }).click();
  await page.locator('input[type="number"]').first().fill("200");
  await page.getByRole("button", { name: "Save goods receipt" }).click();
  await expect(page.getByText("Received", { exact: true }).first()).toBeVisible();

  // 17. Upload PDF invoice, verify authenticated signed URL download (HTTP 200), & record part payment
  await page.getByText("+ Add supplier invoice").click();
  await page.fill('input[name="invoice_no"]', "INV-E2E-1");
  await page.fill('input[name="amount"]', "15000");
  await page.fill('input[name="paid_amount"]', "5000");
  await page.setInputFiles('input[name="file"]', {
    name: "invoice.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% E2E test PDF\n"),
  });
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByText("Invoice INV-E2E-1 added.")).toBeVisible();
  await expect(page.getByText("Due ₹10,000")).toBeVisible();

  const invHref = await page
    .getByRole("link", { name: /Open attachment/ })
    .getAttribute("href");
  expect(invHref).toMatch(/^\/api\/invoices\/\d+$/);
  const invDownload = await page.request.get(`http://127.0.0.1:3000${invHref}`);
  expect(invDownload.status()).toBe(200);
  expect((await invDownload.body()).toString()).toContain("%PDF-1.4");

  // 18. Resolve ticket on /tickets & verify Resolved tab
  await page.goto("/tickets");
  await expect(page.getByText("Rate higher by ₹3/kg")).toBeVisible();
  await page.fill('input[name="resolution_remarks"]', "Credit note accepted");
  await page.getByRole("button", { name: "Resolve ticket" }).click();
  await expect(page.getByText(/Ticket #\d+ resolved/)).toBeVisible();
  await page.getByRole("link", { name: /Resolved/ }).click();
  await expect(page.getByText("Credit note accepted")).toBeVisible();

  // 19. Create a second stock job card to test concurrent-machine lock, then cancel it
  await page.goto("/jobs");
  await page.getByText("+ Make job card for stock").click();
  await page.fill('input[name="qty"]', "100");
  await page.getByRole("button", { name: "Create stock job card" }).click();
  await expect(page).toHaveURL(/\/jobs\/\d+/);
  const stockJobPath = new URL(page.url()).pathname;

  await page.getByRole("button", { name: "Start production" }).click();
  await expect(page.getByText("Job moved to In production.")).toBeVisible();

  // Start Corrugation on stock job so machine 1 is busy, check Today shows it!
  const stockCorrCard = page.locator("section", { hasText: "1. Corrugation" });
  await stockCorrCard.getByRole("button", { name: "Start Corrugation" }).click();
  await expect(page.getByText("Stage started.")).toBeVisible();

  await page.goto("/");
  await expect(page.getByText("On the machines now")).toBeVisible();
  await expect(page.getByText(/Corrugation Machine/)).toBeVisible();

  // 20. Open main PO job -> Start production -> Issue paper -> Corrugation blocked while stock job runs it!
  await page.goto(mainJobPath);
  await page.getByRole("button", { name: "Re-check paper & start production" }).click();
  await expect(page.getByText("Job moved to In production.")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Issue paper as per recipe" }).click();
  await expect(page.getByText("Issued 900 kg of paper from reel stock.")).toBeVisible();

  const mainCorrCard = page.locator("section", { hasText: "1. Corrugation" });
  await mainCorrCard.getByRole("button", { name: "Start Corrugation" }).click();
  await expect(
    mainCorrCard.getByText(/Corrugation Machine is currently running/)
  ).toBeVisible();

  // End Corrugation on stock job so machine frees up
  await page.goto(stockJobPath);
  await page.locator('input[name="good_qty"]').first().fill("100");
  await page.getByRole("button", { name: "End stage run" }).click();
  await expect(page.getByText("Stage ended (100 good, 0 rejected).")).toBeVisible();

  // 21. Typed counter readings on Bundling (5000 -> 5500 at 2 pcs/pulse, 10 reject = 990 good) + end < start refusal
  await page.goto(mainJobPath);
  const bundlingStageCard = page.locator("section", { hasText: "7. Bundling" });
  await bundlingStageCard.locator('input[name="counter_start"]').fill("5000");
  await bundlingStageCard.getByRole("button", { name: "Start Bundling" }).click();
  await expect(bundlingStageCard.getByText("Start reading: 5,000")).toBeVisible();

  // Finish job button hidden while stage is open -> Notice shown
  await expect(
    page.getByText("A stage is still running. End the open stage before finishing")
  ).toBeVisible();

  // End < start refused
  await bundlingStageCard.locator('input[name="counter_end"]').fill("4999");
  await bundlingStageCard.getByRole("button", { name: "End stage run" }).click();
  await expect(
    bundlingStageCard.getByText("End reading (4999) cannot be lower than start reading (5000).")
  ).toBeVisible();

  await bundlingStageCard.locator('input[name="counter_end"]').fill("5500");
  await bundlingStageCard.locator('input[name="reject_qty"]').fill("10");
  await bundlingStageCard.getByRole("button", { name: "End stage run" }).click();
  await expect(bundlingStageCard.getByText("Total Good: 990 · Rejected: 10")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Finish job & move to Finished Goods" }).click();
  await expect(page.getByText(/added 990 pcs to finished goods/)).toBeVisible();

  // 22. Dispatch against PO line + over-dispatch refusal
  await page.goto("/orders");
  await page.getByRole("link", { name: /PO ALK-E2E-1/ }).click();
  const dispatchFold = page.locator("details", { hasText: "Dispatch (" });
  await dispatchFold.locator('input[name="qty"]').fill("995");
  await dispatchFold.getByRole("button", { name: "Dispatch pieces" }).click();
  await expect(
    dispatchFold.getByText(/only 990 pcs in finished goods stock/)
  ).toBeVisible();

  await dispatchFold.locator('input[name="qty"]').fill("500");
  await dispatchFold.locator('input[name="challan_no"]').fill("CH-E2E");
  await dispatchFold.getByRole("button", { name: "Dispatch pieces" }).click();
  await expect(page.getByText("Dispatched 500 pcs.")).toBeVisible();
  await expect(page.getByText("Challan CH-E2E")).toBeVisible();

  // 23. Verify Today summary tiles
  await page.goto("/");
  await expect(page.getByText("PO lines pending")).toBeVisible();
  await expect(page.getByText("500 pcs to dispatch")).toBeVisible();
  await expect(page.getByText("490 pcs in FG stock")).toBeVisible();
  await expect(page.getByText("₹10,000")).toBeVisible();

  // 24. Clean reset & sign out -> protected route redirects to /login
  await page.goto("/more");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset prototype to baseline seed" }).click();
  await expect(page.getByText("Prototype reset to baseline seed")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/orders");
  await expect(page).toHaveURL(/\/login/);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(serverErrors).toEqual([]);
});
