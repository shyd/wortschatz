import { test, expect, devices } from "@playwright/test";
test.use({ ...devices["iPad (gen 7)"], defaultBrowserType: "webkit" });
test("Schatzkiste in getrennten Lehrkraft- und Kinderbrowsern", async ({
  page,
  browser,
}) => {
  const base = process.env.WORTSCHATZ_TEST_URL || "http://localhost:3000";
  await page.addInitScript(() =>
    Object.defineProperty(document, "fullscreenEnabled", { value: false }),
  );
  await page.request.get(base + "/k/00000000");
  await page.goto(base);
  await page.getByRole("button", { name: "Schatzkiste erstellen" }).click();
  const motto =
    "Welche Tiere, Pflanzen und Geräusche entdecken wir bei einem Spaziergang durch den Wald, wenn wir ganz genau hinschauen und zuhören?";
  await page.getByLabel("Motto der Schatzkiste").fill(motto);
  await page.getByRole("button", { name: "Kiste öffnen" }).click();
  await expect(
    page.getByRole("img", { name: "QR-Code zum Beitreten" }),
  ).toBeVisible();
  const code = await page.locator(".code").innerText();
  const enlarge = page.getByRole("button", { name: "QR-Code vergrößern" });
  const preview = enlarge.getByRole("img");
  const qrSource = await preview.getAttribute("src");
  await enlarge.tap();
  const qrDialog = page.getByRole("dialog", {
    name: "Großer QR-Code zum Beitreten",
  });
  await expect(qrDialog.getByText(code, { exact: true })).toBeVisible();
  const largeQr = qrDialog.getByRole("img", { name: "QR-Code zum Beitreten" });
  await expect(largeQr).toHaveAttribute("src", qrSource!);
  for (const size of [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    const box = (await largeQr.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThan(650);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    await expect(
      qrDialog.getByRole("button", { name: "Schließen", exact: true }),
    ).toBeInViewport();
  }
  await largeQr.tap();
  await expect(qrDialog).toHaveCount(0);
  await enlarge.click();
  await largeQr.click();
  await expect(qrDialog).toHaveCount(0);
  await enlarge.tap();
  await qrDialog.getByRole("button", { name: "Schließen", exact: true }).tap();
  await expect(qrDialog).toHaveCount(0);
  await enlarge.focus();
  await page.keyboard.press("Enter");
  await expect(qrDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(enlarge).toBeFocused();
  const childContext = await browser.newContext(devices["iPad (gen 7)"]);
  const child = await childContext.newPage();
  await child.goto(base);
  await child.getByLabel("Beitrittscode").fill(code);
  await child.getByRole("button", { name: "Beitreten" }).click();
  await child.getByRole("button", { name: "Mitmachen" }).click();
  const word = child.getByLabel("Dein Wort oder Satz"),
    send = child.getByRole("button", { name: "In die Kiste legen" });
  await word.fill("Wurzel");
  // The database saved the entry, but the child's first acknowledgement was lost.
  await child.route("**/rest/v1/rpc/kiste", async (route) => {
    if (route.request().postDataJSON().action !== "submit")
      return route.continue();
    await route.fetch();
    await route.abort();
    await child.unroute("**/rest/v1/rpc/kiste");
  });
  await send.click();
  await expect(child.getByRole("alert")).toBeVisible();
  await expect(word).toHaveValue("Wurzel");
  await send.click();
  await expect(word).toHaveValue("");
  await expect(page.getByText("Wurzel", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Kinder", exact: true }).click();
  await page.getByRole("button", { name: "Schreibpause geben" }).click();
  await word.fill("Moos");
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Schreibpause beenden" }).click();
  await expect(send).toBeEnabled();
  await page.getByRole("button", { name: "Tafelansicht", exact: true }).click();
  for (const size of [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await expect(page.getByRole("heading", { name: motto })).toBeVisible();
    const list = (await page.locator(".words").boundingBox())!;
    expect(list.width).toBe(size.width);
    expect(list.y + list.height).toBeCloseTo(size.height, 0);
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(size.height);
  }
  await page.getByRole("button", { name: "Tafelbild einfrieren" }).click();
  await send.click();
  await expect(
    page.getByRole("button", { name: "1 neuen Beitrag übernehmen" }),
  ).toBeVisible();
  await expect(page.getByText("Moos", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "1 neuen Beitrag übernehmen" })
    .click();
  await expect(page.getByText("Moos", { exact: true })).toBeVisible();
  const animal = await child
    .getByText("Du schreibst als")
    .locator("strong")
    .innerText();
  await expect(page.getByText(animal, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Namen aufdecken" }).tap();
  await expect(page.getByText(animal, { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Namen ausblenden" }).tap();
  await expect(page.getByText(animal, { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Vollbild einschalten" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Neueste zuerst" }).tap();
  await expect(page.getByRole("button", { name: "A–Z" })).toBeVisible();
  await expect(page.locator(".words article").first()).toContainText("Moos");
  await page.getByRole("button", { name: "Tafelansicht verlassen" }).tap();
  await expect(page.locator(".project")).toHaveCount(0);
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Zettelwand" }).click();
  const note = page.locator(".note").first();
  await note.scrollIntoViewIfNeeded();
  const box = (await note.boundingBox())!;
  const start = await note.evaluate((el) => (el as HTMLElement).style.left);
  await page.mouse.move(box.x + 30, box.y + 35);
  await page.mouse.down();
  await page.mouse.move(box.x + 85, box.y + 55, { steps: 5 });
  await page.mouse.up();
  await expect
    .poll(() => note.evaluate((el) => (el as HTMLElement).style.left))
    .not.toBe(start);
  await child.setViewportSize({ width: 1024, height: 768 });
  await word.fill("Farn");
  await child.reload();
  await expect(word).toHaveValue("Farn");
  await page.getByRole("button", { name: "Kiste verwalten" }).click();
  await page.getByLabel("Motto ändern").fill("Unter Bäumen");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    child.getByRole("heading", { name: "Unter Bäumen" }),
  ).toBeVisible();
  await expect(word).toHaveValue("Farn");
  await page.getByRole("button", { name: "Kiste verwalten" }).click();
  await page.getByRole("button", { name: "Beiträge leeren" }).click();
  await expect(child.getByText("Wurzel", { exact: true })).toHaveCount(0);
  await expect(word).toBeVisible();
  await page.getByRole("button", { name: "Kiste löschen" }).click();
  await expect(
    child.getByText(/Diese Schatzkiste gibt es nicht mehr/),
  ).toBeVisible();
  await child.reload();
  await expect(
    child.getByText(/Diese Schatzkiste gibt es nicht mehr/),
  ).toBeVisible();
  await childContext.close();
});

test("Private Leitung wiederfinden und zwei Kinder mit gleichem Vornamen unterscheiden", async ({
  page,
  browser,
}) => {
  const base = process.env.WORTSCHATZ_TEST_URL || "http://localhost:3000";
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async ({ url }: ShareData) =>
        sessionStorage.setItem("shared", url!),
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (url: string) => sessionStorage.setItem("copied", url),
      },
    });
  });
  await page.goto(base);
  await page.getByRole("button", { name: "Schatzkiste erstellen" }).click();
  await page.getByLabel("Motto der Schatzkiste").fill("Wörter im Garten");
  await page.getByLabel("Kinder geben ihren Vornamen ein").check();
  await page.getByRole("button", { name: "Kiste öffnen" }).click();
  await expect(page.locator(".code")).toBeVisible();
  const code = await page.locator(".code").innerText();
  await page.getByRole("button", { name: "Beitrittslink teilen" }).tap();
  await page.getByRole("button", { name: "Link kopieren", exact: true }).tap();
  await expect(
    page.getByText("Beitrittslink kopiert", { exact: false }),
  ).toBeVisible();
  const invitations = await page.evaluate(() =>
    ["shared", "copied"].map((key) => sessionStorage.getItem(key)),
  );
  expect(invitations).toEqual(Array(2).fill(new URL("/k/" + code, base).href));
  const link = page.url();
  await page.goto(base);
  await page.getByRole("link", { name: "Wörter im Garten" }).click();
  await expect(page).toHaveURL(link);
  const children = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  try {
    const pages = await Promise.all(children.map((c) => c.newPage()));
    for (const [index, child] of pages.entries()) {
      await child.goto(invitations[index]!);
      await child.getByLabel("Dein Vorname").fill("Mia");
      await child.getByRole("button", { name: "Mitmachen" }).click();
    }
    await pages[0].getByLabel("Dein Wort oder Satz").fill("Rose");
    await pages[0].getByRole("button", { name: "In die Kiste legen" }).click();
    await expect(page.getByText("Rose", { exact: true })).toBeVisible();
    await expect(pages[1].getByText("Rose", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Kinder", exact: true }).click();
    const labels = await Promise.all(
      pages.map((child) =>
        child.getByText("Du schreibst als").locator("strong").innerText(),
      ),
    );
    expect(labels).toEqual(["Mia", "Mia 2"]);
    for (const label of labels) {
      await expect(
        page.locator(".member").getByText(label, { exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: "Kiste verwalten" }).click();
    page.once("dialog", async (d) => {
      await d.accept();
    });
    await page.getByRole("button", { name: "Kiste löschen" }).click();
    await expect(
      page.getByText(/Diese Schatzkiste gibt es nicht mehr/),
    ).toBeVisible();
  } finally {
    await Promise.all(children.map((c) => c.close()));
  }
});
