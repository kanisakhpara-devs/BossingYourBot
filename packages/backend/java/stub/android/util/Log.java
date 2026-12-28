package android.util;

import java.io.PrintWriter;
import java.io.StringWriter;

/** Android's log. Warnings and errors go to System.err, which the app shows; the rest is dropped. */
public final class Log {
  public static final int VERBOSE = 2, DEBUG = 3, INFO = 4, WARN = 5, ERROR = 6, ASSERT = 7;

  private static int say(String tag, String text, Throwable e) {
    // the SDK's own chatter is not the team's
    if (!tag.startsWith("RobotCore") && !tag.equals("ThreadPool"))
      System.err.println(tag + ": " + text + (e == null ? "" : " " + e));
    return 0;
  }

  public static int v(String t, String m) { return 0; }
  public static int v(String t, String m, Throwable e) { return 0; }
  public static int d(String t, String m) { return 0; }
  public static int d(String t, String m, Throwable e) { return 0; }
  public static int i(String t, String m) { return 0; }
  public static int i(String t, String m, Throwable e) { return 0; }
  public static int w(String t, String m) { return say(t, m, null); }
  public static int w(String t, String m, Throwable e) { return say(t, m, e); }
  public static int w(String t, Throwable e) { return say(t, "", e); }
  public static int e(String t, String m) { return say(t, m, null); }
  public static int e(String t, String m, Throwable e) { return say(t, m, e); }
  public static int wtf(String t, String m) { return say(t, m, null); }
  public static int wtf(String t, String m, Throwable e) { return say(t, m, e); }
  public static int wtf(String t, Throwable e) { return say(t, "", e); }
  public static boolean isLoggable(String t, int level) { return false; }
  public static int println(int priority, String t, String m) { return 0; }

  public static String getStackTraceString(Throwable e) {
    if (e == null) return "";
    StringWriter s = new StringWriter();
    e.printStackTrace(new PrintWriter(s));
    return s.toString();
  }
}
