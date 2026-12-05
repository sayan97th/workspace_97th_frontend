"""
Builds the default tab icons in `src/app` from the 1024 px brand square.

The red "97" glyph is lifted out of `src/images/logo/97-profile_primary.png`
(white glyph on the brand red) as a mask, so every size is a downscale of a
large source. A 48 px source was upscaled on retina screens (macOS draws a tab
icon at 32 px @2x) and looked soft and distorted.

Output:
- favicon.ico: 16, 32, 48 and 64 px frames, red glyph, transparent.
- icon.png: 512 px red glyph, picked by retina browsers and Safari.
- apple-icon.png: 180 px brand square for macOS and iOS bookmarks, Dock and home screen.

Usage: python3 scripts/build-favicons.py src/images/logo/97-profile_primary.png src/app
"""
import sys

from PIL import Image

ICO_SIZES = [(16, 16), (32, 32), (48, 48), (64, 64)]
GLYPH_PADDING = 1.04


def buildGlyphMask(source_image):
    """White glyph on red becomes an alpha mask, centered on a square canvas."""
    background_green = source_image.getpixel((20, 20))[1]
    glyph_green = source_image.getpixel((400, 262))[1]
    alpha_mask = source_image.getchannel("G").point(
        lambda value: max(0, min(255, round((value - background_green) * 255 / (glyph_green - background_green))))
    )
    glyph_box = alpha_mask.point(lambda value: 255 if value > 8 else 0).getbbox()
    glyph_width, glyph_height = glyph_box[2] - glyph_box[0], glyph_box[3] - glyph_box[1]
    canvas_side = round(max(glyph_width, glyph_height) * GLYPH_PADDING)
    square_mask = Image.new("L", (canvas_side, canvas_side), 0)
    square_mask.paste(alpha_mask.crop(glyph_box), ((canvas_side - glyph_width) // 2, (canvas_side - glyph_height) // 2))
    return square_mask


def renderGlyph(square_mask, brand_rgb, size):
    """Brand red glyph on transparent, downscaled with Lanczos so thin strokes stay crisp."""
    glyph_image = Image.new("RGBA", (size, size), (*brand_rgb, 0))
    glyph_image.putalpha(square_mask.resize((size, size), Image.LANCZOS))
    return glyph_image


def main():
    source_path, output_dir = sys.argv[1], sys.argv[2]
    source_image = Image.open(source_path).convert("RGB")
    brand_rgb = source_image.getpixel((20, 20))
    square_mask = buildGlyphMask(source_image)

    renderGlyph(square_mask, brand_rgb, 512).save(f"{output_dir}/icon.png", optimize=True)
    renderGlyph(square_mask, brand_rgb, 256).save(f"{output_dir}/favicon.ico", sizes=ICO_SIZES)
    source_image.resize((180, 180), Image.LANCZOS).save(f"{output_dir}/apple-icon.png", optimize=True)


if __name__ == "__main__":
    main()
