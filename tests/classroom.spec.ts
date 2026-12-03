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
    expect(Math.min(box.width, box.height)).toBeGreaterThan(420);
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

test("Geteiltes iPad behält Profile und Entwürfe, Einladen zeigt 23 Teilnahmen", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const base = process.env.WORTSCHATZ_TEST_URL || "http://localhost:3000";
  await page.goto(base);
  await page.getByRole("button", { name: "Schatzkiste erstellen" }).click();
  await page.getByLabel("Motto der Schatzkiste").fill("Grüße aus der Klasse");
  await page.getByLabel("Kinder geben ihren Vornamen ein").check();
  await page.getByLabel("iPad-Weitergabe erlauben").check();
  await page.getByRole("button", { name: "Kiste öffnen" }).click();
  const code = await page.locator(".code").innerText();
  await page.getByRole("button", { name: "QR-Code vergrößern" }).tap();
  const qr = page.getByRole("dialog", { name: "Großer QR-Code zum Beitreten" });
  await expect(
    qr.getByRole("heading", { name: "0 Kinder dabei" }),
  ).toBeVisible();

  const context = await browser.newContext(devices["iPad (gen 7)"]);
  try {
    const child = await context.newPage();
    await child.goto(base + "/k/" + code);
    const name = child.getByLabel("Dein Vorname");
    const join = child.getByRole("button", { name: "Mitmachen", exact: true });
    const firstJoin = child.waitForRequest(
      (req) =>
        req.url().endsWith("/rpc/kiste") &&
        req.postDataJSON()?.action === "join",
    );
    await name.fill("Mia");
    await join.tap();
    const rpc = await firstJoin;
    const word = child.getByLabel("Dein Wort oder Satz");
    await word.fill("Füße");
    expect(
      await word.evaluate(async (el) => {
        const fonts = await document.fonts.load("16px Andika", "Füße");
        return (
          getComputedStyle(el).fontFamily.includes("Andika") && fonts.length > 0
        );
      }),
    ).toBe(true);
    await child.getByRole("button", { name: "In die Kiste legen" }).tap();
    await expect(word).toHaveValue("");
    await word.fill("Mias Entwurf");
    const handoff = child.getByRole("button", { name: "iPad weitergeben" });
    await handoff.tap();
    await child
      .getByRole("button", { name: "Neues Kind mitmachen lassen" })
      .tap();
    await expect(name).toBeFocused();
    await name.fill("Mia");
    await child.route("**/rest/v1/rpc/kiste", async (route) => {
      if (route.request().postDataJSON().action !== "join_shared")
        return route.continue();
      await route.fetch();
      await route.abort();
      await child.unroute("**/rest/v1/rpc/kiste");
    });
    await join.tap();
    await expect(child.getByRole("alert")).toBeVisible();
    await expect(word).toHaveValue("Mias Entwurf");
    await join.tap();
    await expect(child.getByText("Mia 2", { exact: true })).toBeVisible();
    await expect(child.getByText("Füße", { exact: true })).toHaveCount(0);
    await expect(
      qr.getByRole("heading", { name: "2 Kinder dabei" }),
    ).toBeVisible();
    await expect(qr.getByText("Mia 2", { exact: true })).toBeVisible();
    await word.fill("Zweiter Entwurf");
    await handoff.tap();
    await child.getByRole("button", { name: "Mia", exact: true }).tap();
    await expect(word).toHaveValue("Mias Entwurf");
    await expect(child.getByText("Füße", { exact: true })).toBeVisible();
    await handoff.tap();
    await child.getByRole("button", { name: "Mia 2", exact: true }).tap();
    await expect(word).toHaveValue("Zweiter Entwurf");
    await child.reload();
    await expect(word).toHaveValue("Zweiter Entwurf");

    const headers = await rpc.allHeaders();
    for (let i = 3; i <= 23; i++) {
      const response = await page.request.post(rpc.url(), {
        headers: {
          apikey: headers.apikey,
          authorization: headers.authorization,
        },
        data: {
          action: "join",
          payload: { code, secret: crypto.randomUUID(), name: "Kind " + i },
        },
      });
      expect(response.ok()).toBe(true);
    }
    await expect(
      qr.getByRole("heading", { name: "23 Kinder dabei" }),
    ).toBeVisible();
    await expect(qr.getByRole("listitem")).toHaveCount(23);
    await expect(qr.getByRole("list")).toHaveCSS("list-style-type", "none");
    await expect(qr.getByRole("listitem").first()).toHaveCSS(
      "background-color",
      "rgb(227, 240, 220)",
    );
    for (const viewport of [
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(viewport);
      const box = (await qr.getByRole("img").boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThan(420);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      await expect(qr.getByRole("list")).toBeInViewport();
    }
    await page.setViewportSize({ width: 320, height: 600 });
    expect(
      await qr.getByRole("list").evaluate((list) => {
        list.scrollTop = list.scrollHeight;
        return list.scrollTop;
      }),
    ).toBeGreaterThan(0);
    await expect(qr.getByRole("img")).toBeInViewport();
    await qr.getByRole("button", { name: "Schließen", exact: true }).tap();
    await page.getByRole("button", { name: "Dunkel", exact: true }).tap();
    await expect(page.getByRole("listitem").first()).toHaveCSS(
      "background-color",
      "rgb(40, 63, 52)",
    );
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByRole("button", { name: "Kiste verwalten" }).tap();
    const setting = page.getByLabel("iPad-Weitergabe erlauben");
    await setting.click();
    await expect(setting).not.toBeChecked();
    await expect(handoff).toHaveCount(0);
    await expect(word).toHaveValue("Zweiter Entwurf");
    await setting.click();
    await expect(setting).toBeChecked();
    await handoff.tap();
    await expect(
      child.getByRole("button", { name: "Mia", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
    if (await qr.isVisible())
      await qr.getByRole("button", { name: "Schließen", exact: true }).tap();
    if (
      !(await page.getByRole("button", { name: "Kiste löschen" }).isVisible())
    ) {
      await page.getByRole("button", { name: "Kiste verwalten" }).tap();
    }
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Kiste löschen" }).tap();
  }
});

test("Kiste kopieren übernimmt Einstellungen, der private Zusatz startet leer", async ({
  page,
  browser,
}) => {
  const base = process.env.WORTSCHATZ_TEST_URL || "http://localhost:3000";
  await page.goto(base);
  await page.getByRole("button", { name: "Schatzkiste erstellen" }).tap();
  await page.getByLabel("Motto der Schatzkiste").fill("Wörter für den Herbst");
  await page.getByLabel("Zusatz", { exact: true }).fill("Klasse 3a");
  await page.getByLabel("Kinder geben ihren Vornamen ein").check();
  await page.getByLabel("iPad-Weitergabe erlauben").check();
  await page.getByRole("button", { name: "Kiste öffnen" }).tap();
  const firstCode = await page.locator(".code").innerText();
  const original = page.url();
  await expect(page.getByText("Klasse 3a", { exact: true })).toBeVisible();

  const context = await browser.newContext(devices["iPad (gen 7)"]);
  try {
    const child = await context.newPage();
    await child.goto(base + "/k/" + firstCode);
    await child.getByLabel("Dein Vorname").fill("Mia");
    await child.getByRole("button", { name: "Mitmachen" }).tap();
    await child.getByLabel("Dein Wort oder Satz").fill("Kastanie");
    await child.getByRole("button", { name: "In die Kiste legen" }).tap();
    await expect(child.getByText("Klasse 3a", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Kastanie", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Kiste verwalten" }).tap();
    const copy = page.getByRole("button", {
      name: "Kiste kopieren",
      exact: true,
    });
    const form = page.getByRole("region", { name: "Kiste kopieren" });
    await copy.tap();
    await form.getByRole("button", { name: "Abbrechen" }).tap();
    await expect(form).toHaveCount(0);
    await expect(page).toHaveURL(original);
    await copy.tap();
    await expect(form.getByLabel("Motto der Schatzkiste")).toHaveValue(
      "Wörter für den Herbst",
    );
    await expect(form.getByLabel("Zusatz", { exact: true })).toHaveValue("");
    await expect(
      form.getByLabel("Kinder geben ihren Vornamen ein"),
    ).toBeChecked();
    await expect(form.getByLabel("iPad-Weitergabe erlauben")).toBeChecked();
    await form.getByRole("button", { name: "Kopie erstellen" }).tap();
    await expect(page).not.toHaveURL(original);
    await expect(
      page.getByRole("heading", { name: "0 Kinder dabei" }),
    ).toBeVisible();
    const newCode = await page.locator(".code").innerText();
    expect(newCode).not.toBe(firstCode);
    await expect(page.getByText("Kastanie", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Kiste verwalten" }).tap();
    const extra = page.getByLabel("Zusatz", { exact: true });
    await expect(extra).toHaveValue("");
    await extra.fill("Nr. 2 / 12.12.2026");
    await page.getByRole("button", { name: "Speichern", exact: true }).tap();
    await expect(
      page.getByText("Nr. 2 / 12.12.2026", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Kiste verwalten" }).tap();
    await extra.fill("");
    await page.getByRole("button", { name: "Speichern", exact: true }).tap();
    await expect(
      page.getByText("Nr. 2 / 12.12.2026", { exact: true }),
    ).toHaveCount(0);
    await page.goto(base);
    await expect(
      page.getByRole("link", { name: new RegExp(newCode) }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: new RegExp("Klasse 3a.*" + firstCode) })
      .tap();
    await expect(page).toHaveURL(original);
    await expect(page.getByText("Kastanie", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Kinder", exact: true }).tap();
    await expect(page.getByText("Mia", { exact: true }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});
