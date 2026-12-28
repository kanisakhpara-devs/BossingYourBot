package android.graphics;

/** What teams use of it: colour sensor readings to HSV and back. */
public class Color {
  public static final int BLACK = 0xFF000000, WHITE = 0xFFFFFFFF, RED = 0xFFFF0000, GREEN = 0xFF00FF00,
      BLUE = 0xFF0000FF, YELLOW = 0xFFFFFF00, CYAN = 0xFF00FFFF, MAGENTA = 0xFFFF00FF, GRAY = 0xFF888888,
      TRANSPARENT = 0;

  public static int alpha(int c) { return c >>> 24; }
  public static int red(int c) { return (c >> 16) & 0xFF; }
  public static int green(int c) { return (c >> 8) & 0xFF; }
  public static int blue(int c) { return c & 0xFF; }
  public static int rgb(int r, int g, int b) { return argb(255, r, g, b); }
  public static int argb(int a, int r, int g, int b) { return a << 24 | r << 16 | g << 8 | b; }

  public static void colorToHSV(int c, float[] hsv) { RGBToHSV(red(c), green(c), blue(c), hsv); }

  public static void RGBToHSV(int r, int g, int b, float[] hsv) {
    float max = Math.max(r, Math.max(g, b)), range = max - Math.min(r, Math.min(g, b));
    float h = 0;
    if (range > 0) {
      if (max == r) h = ((g - b) / range + 6) % 6;
      else if (max == g) h = (b - r) / range + 2;
      else h = (r - g) / range + 4;
    }
    hsv[0] = h * 60;
    hsv[1] = max == 0 ? 0 : range / max;
    hsv[2] = max / 255;
  }

  public static int HSVToColor(float[] hsv) { return HSVToColor(255, hsv); }

  public static int HSVToColor(int a, float[] hsv) {
    float[] out = new float[3];
    for (int i = 0; i < 3; i++) {
      float k = (new int[] {5, 3, 1}[i] + hsv[0] / 60) % 6;
      out[i] = hsv[2] - hsv[2] * hsv[1] * Math.max(0, Math.min(Math.min(k, 4 - k), 1));
    }
    return argb(a, Math.round(out[0] * 255), Math.round(out[1] * 255), Math.round(out[2] * 255));
  }
}
