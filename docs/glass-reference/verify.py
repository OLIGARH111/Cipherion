"""Local WebKit regression check. Use a disposable Cipherion DATA_DIR."""
import base64
import io
import secrets
import sys
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright


def compare(page, name, selector):
    """Compare the same layer with normal, zero and restored displacement."""
    def frame():
        page.wait_for_timeout(240)
        png = page.screenshot(clip={"x": 0, "y": 758, "width": 390, "height": 86})
        return Image.open(io.BytesIO(png)).convert("RGB")

    original = frame()
    # The spring updates the original filter. Override the URL of just this
    # surface, leaving its blur, colour, opacity and neighbouring layers intact.
    rule = page.locator(selector).evaluate("""(el, selector) => {
        const url = el.style.filter;
        const id = url.match(/#([a-z0-9-]+)/)[1];
        const filter = document.getElementById(id);
        const copy = filter.cloneNode(true);
        copy.id = 'flat-' + id;
        for (const map of copy.querySelectorAll('feDisplacementMap')) map.setAttribute('scale','0');
        filter.parentElement.append(copy);
        return selector + '{filter:' + url.replace(id, copy.id) + '!important}';
    }""", selector)
    override = page.add_style_tag(content=rule)
    flat = frame()
    override.evaluate("style => style.remove()")
    restored = frame()

    def changed(image):
        diff = ImageChops.difference(original, image)
        pixels = diff.get_flattened_data() if hasattr(diff, "get_flattened_data") else diff.getdata()
        return sum(max(pixel) > 8 for pixel in pixels)

    signal, noise = changed(flat), changed(restored)
    print(f"{name}: {signal} changed pixels, {noise} control pixels")
    assert signal > 100 + 2 * noise
    diff = ImageChops.difference(original, flat).point(lambda v: min(255, v * 5))
    return original, flat, diff


def run(browser, url, photo):
    context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True)
    response = context.request.post(url + "/api/auth", headers={"Origin": url}, data={
        "register": True, "name": "Glass", "username": "glass" + secrets.token_hex(5),
        "password": secrets.token_urlsafe(24)
    })
    assert response.ok, response.status
    user = response.json()["user"]["id"]
    page = context.new_page()
    page.add_init_script(f"localStorage.setItem('cipherion-active-account', '{user}')")
    page.goto(url, wait_until="domcontentloaded")
    page.locator(".rail .nav").wait_for()
    for _ in range(6):
        page.wait_for_timeout(700)
        page.evaluate("document.querySelector('dialog[open]')?.close()")
    page.evaluate("""async src => (await import('/settings.js')).applyTheme({
        theme:'Emerald', lightMode:true, wallpaper:{kind:'photo',src}
    })""", "data:image/webp;base64," + base64.b64encode(photo.read_bytes()).decode())
    page.locator(".nav .lg-drop .ci-optical-source").wait_for()
    page.wait_for_timeout(900)
    assert not page.locator("lg-layer .chat-item,lg-layer .message,lg-layer .nav-label").count()
    assert page.locator(".nav > button .nav-label").count() == 4
    page.add_style_tag(content="* {animation-play-state:paused!important}")
    images = compare(page, "bar", ".nav .lg-pane .ci-optical-source")
    page.mouse.move(64, 801)
    page.mouse.down()
    page.mouse.move(158, 801, steps=9)
    page.wait_for_timeout(1400)
    assert page.locator(".nav .lg-drop").bounding_box()["height"] > page.locator(".nav").bounding_box()["height"]
    zoom = page.locator(".nav > button").nth(1).evaluate("e => e.style.getPropertyValue('--ci-zoom')")
    assert float(zoom) > 1.1
    images += compare(page, "loupe", ".nav .lg-drop .ci-optical-source")
    page.mouse.up()
    page.wait_for_timeout(1450)
    assert page.locator(".nav > button").nth(1).evaluate("e => e.classList.contains('active')")
    page.emulate_media(reduced_motion="reduce")
    page.locator(".nav .lg-drop").wait_for(state="detached")
    assert page.locator(".nav > button.active").count() == 1
    sheet = Image.new("RGB", (1178, 176), "#888888")
    for i, image in enumerate(images):
        sheet.paste(image, ((i % 3) * 394, (i // 3) * 90))
    sheet.save("webkit-optics.png")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        wk = pw.webkit.launch()
        try:
            run(wk, f"http://127.0.0.1:{int(sys.argv[1])}", Path(sys.argv[2]))
        finally:
            wk.close()
