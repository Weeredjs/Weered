import { test, expect, type Page } from "@playwright/test";
import { stamp as uniqueStamp } from "./names";

// Home ends at the foot of the window, on a laptop as on a desk monitor: the
// build card and the chat are its last row, and a laptop used to cut both off
// across the middle (2026-12-30, styles/52-home-short.css). A new member, whose
// Home is the stock one: under their welcome first, then without it. Needs
// registration, so it shares the auth journey's gate (the captcha-free CI stack).
const LARGER = [
  { name: "a desk monitor", width: 1889, height: 942 },
  { name: "1920x1080 at 125%", width: 1536, height: 704 },
];
const SMALLER = [
  { name: "1366x768", width: 1366, height: 625 },
  { name: "1280x720", width: 1280, height: 593 },
];

/** How far a thing's foot is below the window's. */
const below = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return Math.round(b.y + b.height - page.viewportSize()!.height);
};

test.describe("Home on a laptop", () => {
  test.skip(!process.env.E2E_AUTH, "needs the captcha-free CI stack (E2E_AUTH=1)");

  test("ends at the foot of the window, chat and all", async ({ page }) => {
    test.setTimeout(90_000);
    const username = ("hf" + uniqueStamp()).toLowerCase().slice(0, 24);
    await page.goto("/login?mode=register&next=%2Fhome");
    await page.getByPlaceholder("your_handle").fill(username);
    await page.getByPlaceholder("you@example.com").fill(`${username}@example.com`);
    await page.getByPlaceholder("••••••••••").fill("E2ePassword!123");
    await page.locator(".wl-btn").click();
    await expect(page.locator("html")).toHaveAttribute("data-weered-authed", "1", {
      timeout: 15000,
    });

    // The first-run questions, out of the way: cookies, then the layout gallery.
    await page.evaluate(() => localStorage.setItem("weered_push_later", String(Date.now())));
    await page.goto("/home");
    const cookies = page.getByRole("dialog", { name: /cookie consent/i });
    const gallery = page.getByRole("dialog", { name: /pick a layout/i });
    await expect(cookies.or(gallery).first()).toBeVisible({ timeout: 20000 });
    if (await cookies.isVisible())
      await cookies.getByRole("button", { name: /essentials only/i }).click();
    await expect(gallery).toBeVisible({ timeout: 20000 });
    await gallery.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(gallery).toBeHidden();

    const home = page.locator(".weered-home-view");
    const say = ".weered-chathere .weered-say";
    await expect(page.locator(say)).toBeVisible({ timeout: 20000 });
    const fits = async (windows: typeof LARGER, how: string) => {
      for (const { name, ...size } of windows) {
        await page.setViewportSize(size);
        const over = () => home.evaluate((el) => el.scrollHeight - el.clientHeight);
        await expect.poll(over, `${name}, ${how}: nothing to scroll to`).toBeLessThanOrEqual(12);
        expect(await below(page, say), `${name}, ${how}: the message box shows`).toBeLessThan(0);
        expect(
          await below(page, ".home-build-lobby"),
          `${name}, ${how}: the build card is whole`,
        ).toBeLessThanOrEqual(0);
      }
    };
    const welcome = page.locator(".ftp-card");
    await expect(welcome).toBeVisible();
    await fits(LARGER, "welcomed");
    await welcome.getByRole("button", { name: "Dismiss" }).click();
    await fits([...LARGER, ...SMALLER], "after");
  });
});
