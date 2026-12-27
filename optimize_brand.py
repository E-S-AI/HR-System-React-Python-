from pathlib import Path
from PIL import Image

BRAND = Path("frontend/public/brand")
print("Files found:", [p.name for p in BRAND.iterdir()] if BRAND.exists() else "FOLDER NOT FOUND")

def convert_one(stem: str, max_w: int, quality: int):
    for ext in (".png", ".jpg", ".jpeg", ".PNG", ".JPG", ".JPEG"):
        src = BRAND / f"{stem}{ext}"
        if src.exists():
            img = Image.open(src)
            if img.width > max_w:
                ratio = max_w / img.width
                img = img.resize((max_w, int(img.height * ratio)), Image.Resampling.LANCZOS)
            out = BRAND / f"{stem}.webp"
            img.save(out, "WEBP", quality=quality, method=6)
            print(f"{src.name} ({src.stat().st_size // 1024} KB) -> {out.name} ({out.stat().st_size // 1024} KB)")
            return
    print(f"Not found: {stem}.*")

convert_one("splash-screen", max_w=1280, quality=80)
convert_one("logo", max_w=512, quality=85)
convert_one("footer-pattern", max_w=1200, quality=80)
