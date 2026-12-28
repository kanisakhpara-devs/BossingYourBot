package android.os;

import java.io.File;

public class Environment {
  /** A folder of its own, so a team's log files do not end up all over the computer. */
  public static File getExternalStorageDirectory() { return new File(System.getProperty("bossingyourbot.files", "files")); }
}
