import { test, expect, devices } from "@playwright/test";

test.use({
  ...devices["iPad (gen 7)"],
  defaultBrowserType: "chromium",
  colorScheme: "dark",
});
test("Zettel ziehen, mit zwei Fingern zoomen und die gefrorene Tafel verschieben", async ({
  page,
  context,
  browser,
}) => {
  const base = process.env.WORTSCHATZ_TEST_URL ?? "http://localhost:3000";
  await page.goto(base);
  await page.getByRole("button", { name: "Schatzkiste erstellen" }).tap();
  await page.getByLabel("Motto der Schatzkiste").fill("Gestenprobe");
  await page.getByRole("button", { name: "Kiste öffnen" }).tap();
  const code = await page.locator(".code").innerText();
  const child = await browser.newContext(devices["iPad (gen 7)"]);
  try {
    const kid = await child.newPage();
    await kid.goto(base + "/k/" + code);
    await kid.getByRole("button", { name: "Mitmachen" }).tap();
    await kid.getByLabel("Dein Wort oder Satz").fill("Blatt");
    await kid.getByRole("button", { name: "In die Kiste legen" }).tap();
    await expect(page.getByText("Blatt", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Zettelwand" }).tap();
    await page.getByRole("button", { name: "Tafelansicht", exact: true }).tap();
    await page.getByRole("button", { name: "Tafelbild einfrieren" }).tap();

    const note = page.locator(".note").first(),
      board = page.locator(".board");
    await board.scrollIntoViewIfNeeded();
    const client = await context.newCDPSession(page);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      points: { id: number; x: number; y: number }[],
    ) => client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const box = (await note.boundingBox())!;
    const finger = { id: 1, x: box.x + 90, y: box.y + 70 };
    const pos = () =>
      note.evaluate((el) => Number.parseFloat((el as HTMLElement).style.left));
    const before = await pos();
    const ack = page.waitForResponse(
      (res) =>
        res.url().includes("/rpc/kiste") &&
        res.request().postDataJSON()?.action === "move" &&
        res.ok(),
    );
    await touch("touchStart", [finger]);
    await touch("touchMove", [{ ...finger, x: finger.x - 65 }]);
    await touch("touchEnd", []);
    await ack;
    await expect.poll(pos).toBe(before - 65);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await kid.getByLabel("Dein Wort oder Satz").fill("Ast");
    await kid.getByRole("button", { name: "In die Kiste legen" }).tap();
    await expect(
      page.getByRole("button", { name: "1 neuen Beitrag übernehmen" }),
    ).toBeVisible();
    await expect(page.locator(".note")).toHaveCount(1);
    await expect.poll(pos).toBe(before - 65);

    const at = (await note.boundingBox())!;
    const a = { id: 1, x: at.x + 72, y: at.y + 72 },
      b = { id: 2, x: at.x + 120, y: at.y + 72 };
    await touch("touchStart", [a]);
    await touch("touchStart", [a, b]);
    await touch("touchMove", [
      { ...a, x: a.x - 24, y: a.y + 20 },
      { ...b, x: b.x + 24, y: b.y + 20 },
    ]);
    await touch("touchEnd", []);
    await expect(page.locator(".zoomValue")).toHaveText("200 %");
    expect((await note.boundingBox())!.width).toBeCloseTo(at.width * 2, 0);
    expect((await note.boundingBox())!.y + at.height).toBeCloseTo(
      at.y + 72 + 20,
      0,
    );
    expect(await pos()).toBe(before - 65);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const area = (await board.boundingBox())!;
    const space = {
      id: 1,
      x: area.x + 100,
      y: area.y + area.height - 20,
    };
    const screenX = (await note.boundingBox())!.x;
    await touch("touchStart", [space]);
    await touch("touchMove", [{ ...space, x: space.x - 50 }]);
    await touch("touchEnd", []);
    expect((await note.boundingBox())!.x).toBeCloseTo(screenX - 50, 0);
    expect(await pos()).toBe(before - 65);
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(
      page.getByRole("button", { name: "Vergrößern" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Vollbild einschalten" }).tap();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement?.className))
      .toBe("project");
    await expect(page.locator(".zoomValue")).toHaveText("200 %");
    await expect(
      page.getByRole("button", { name: "1 neuen Beitrag übernehmen" }),
    ).toBeVisible();
    await page.evaluate(() => document.exitFullscreen());
    await expect(page.locator(".project")).toBeVisible();
    const animal = await kid
      .getByText("Du schreibst als")
      .locator("strong")
      .innerText();
    await expect(page.getByText(animal, { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Neueste zuerst" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Namen aufdecken" }).tap();
    await expect(note.locator("small")).toHaveText(animal);
    await expect(note.locator("small")).toHaveCSS("color", "rgb(38, 62, 51)");
    await page.getByRole("button", { name: "Namen ausblenden" }).tap();
    await expect(page.locator(".zoomValue")).toHaveText("200 %");
    const landscape = (await board.boundingBox())!;
    expect(landscape.x).toBe(0);
    expect(landscape.width).toBe(1024);
    expect(landscape.y).toBeLessThan(150);
    expect(landscape.y + landscape.height).toBeCloseTo(768, 0);
    await page.getByRole("button", { name: "Alles zeigen" }).tap();
    await expect(page.locator(".zoomValue")).toHaveText("100 %");
    await note.tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Schließen", exact: true }).tap();
    await page.getByRole("button", { name: "Vollbild einschalten" }).tap();
    await expect
      .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
      .toBe(true);
    await page.getByRole("button", { name: "Tafelansicht verlassen" }).tap();
    await expect(page.locator(".project")).toHaveCount(0);
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
    await page.reload();
    await page.getByRole("button", { name: "Zettelwand" }).tap();
    await expect.poll(pos).toBe(before - 65);
  } finally {
    await child.close();
    await page.reload();
    await page.getByRole("button", { name: "Kiste verwalten" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Kiste löschen" }).click();
    await expect(
      page.getByText(/Diese Schatzkiste gibt es nicht mehr/),
    ).toBeVisible();
  }
});
