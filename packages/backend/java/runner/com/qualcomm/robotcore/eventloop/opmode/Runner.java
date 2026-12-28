package com.qualcomm.robotcore.eventloop.opmode;

import com.google.gson.*;
import com.qualcomm.robotcore.hardware.Gamepad;
import com.qualcomm.robotcore.hardware.PIDFCoefficients;
import com.qualcomm.robotcore.robocol.TelemetryMessage;
import java.io.*;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Stream;
import org.firstinspires.ftc.robotcore.internal.opmode.OpModeServices;

/**
 * Runs a team's OpModes on a computer. It talks to the backend in lines of JSON over standard input and output
 * (teamCode/runner.ts has the other end). It is in the SDK's own package because starting an OpMode is not public.
 * Usage: Runner <folder with the team's classes>
 */
public class Runner {
  static final Sense sense = new Sense();
  private static PrintStream out;
  private static final Gson gson = new GsonBuilder().serializeSpecialFloatingPointValues().create();
  private static volatile Session session;

  public static void main(String[] args) throws Exception {
    out = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
    PrintStream log = new PrintStream(new LogLines(), true, "UTF-8");
    System.setOut(log);
    System.setErr(log);
    say("list", o -> o.add("ops", opModes(Paths.get(args[0]))));
    Thread sender = new Thread(Runner::sendCommands, "commands");
    sender.setDaemon(true);
    sender.start();

    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    for (String line; (line = in.readLine()) != null; ) {
      JsonObject m = new JsonParser().parse(line).getAsJsonObject();
      Session s = session;
      switch (m.get("t").getAsString()) {
        case "sense":
          sense.read(m);
          if (s != null) s.pad = m.getAsJsonObject("g");
          break;
        case "init":
          if (s != null) s.wanted = Session.STOP;
          session = new Session();
          session.begin(m.get("c").getAsString());
          break;
        case "start":
          if (s != null) s.wanted = Session.RUN;
          break;
        case "stop":
          if (s != null) s.wanted = Session.STOP;
          break;
      }
    }
    System.exit(0); // the app has gone
  }

  interface Fill {
    void into(JsonObject o);
  }

  static void say(String type, Fill fill) {
    JsonObject o = new JsonObject();
    o.addProperty("t", type);
    fill.into(o);
    String line = gson.toJson(o);
    synchronized (out) {
      out.println(line);
    }
  }

  /** Every class with @TeleOp or @Autonomous and without @Disabled, like on the Driver Station. */
  private static JsonArray opModes(Path root) {
    List<String> names = new ArrayList<>();
    try (Stream<Path> files = Files.walk(root)) {
      files
          .filter(f -> f.toString().endsWith(".class"))
          .forEach(f -> names.add(root.relativize(f).toString().replaceAll("\\.class$", "").replaceAll("[/\\\\]", ".")));
    } catch (IOException e) {
      System.err.println(e);
    }
    Collections.sort(names);
    JsonArray list = new JsonArray();
    for (String name : names) {
      try {
        Class<?> c = Class.forName(name, false, Runner.class.getClassLoader());
        TeleOp t = c.getAnnotation(TeleOp.class);
        Autonomous a = c.getAnnotation(Autonomous.class);
        if ((t == null && a == null) || c.isAnnotationPresent(Disabled.class)) continue;
        if (!OpMode.class.isAssignableFrom(c) || Modifier.isAbstract(c.getModifiers())) continue;
        String shown = t != null ? t.name() : a.name();
        JsonObject o = new JsonObject();
        o.addProperty("id", name);
        o.addProperty("name", shown.isEmpty() ? c.getSimpleName() : shown);
        o.addProperty("group", t != null ? t.group() : a.group());
        o.addProperty("auto", t == null);
        if (a != null) o.addProperty("next", a.preselectTeleOp());
        list.add(o);
      } catch (Throwable e) { // one class with something missing must not hide the others
        System.err.println(name + " was left out: " + e);
      }
    }
    return list;
  }

  /** Tells the simulator what the motors and servos should do, up to 200 times a second and only when it changed. */
  private static void sendCommands() {
    while (true) {
      try {
        Thread.sleep(5);
      } catch (InterruptedException e) {
        return;
      }
      Session s = session;
      if (s == null || !s.hardware.changed) continue;
      s.hardware.changed = false;
      say(
          "cmd",
          o -> {
            JsonObject motors = new JsonObject();
            s.hardware.motors.forEach(
                (name, m) -> {
                  JsonObject j = new JsonObject();
                  j.addProperty("mode", m.mode.name());
                  j.addProperty("p", m.enabled && !s.over ? finite(m.power) : 0);
                  if (m.velocity != null && m.enabled && !s.over) j.addProperty("v", finite(m.velocity));
                  j.addProperty("g", m.target);
                  j.addProperty("brake", m.zero != com.qualcomm.robotcore.hardware.DcMotor.ZeroPowerBehavior.FLOAT);
                  j.addProperty("resets", SimHardware.resets.get(name));
                  j.add("k", pidf(m.speed));
                  j.addProperty("kp", finite(m.position.p));
                  motors.add(name, j);
                });
            o.add("m", motors);
            JsonObject servos = new JsonObject();
            s.hardware.servos.forEach((name, v) -> servos.add(name, v.isNaN() ? JsonNull.INSTANCE : new JsonPrimitive(v)));
            o.add("s", servos);
            JsonObject spinning = new JsonObject();
            s.hardware.spinning.forEach((name, v) -> spinning.addProperty(name, s.over ? 0 : finite(v)));
            o.add("c", spinning);
          });
    }
  }

  private static double finite(double v) {
    return Double.isNaN(v) || Double.isInfinite(v) ? 0 : v;
  }

  private static JsonArray pidf(PIDFCoefficients k) {
    JsonArray a = new JsonArray();
    for (double v : new double[] {k.p, k.i, k.d, k.f}) a.add(new JsonPrimitive(finite(v)));
    return a;
  }

  /** One OpMode, from Init to Stop. */
  static class Session implements OpModeServices {
    static final int INIT = 0, RUN = 1, STOP = 2;
    final SimHardware hardware = new SimHardware();
    volatile int wanted = INIT;
    volatile boolean over;
    volatile JsonObject pad;
    private OpMode op;
    private long lastTelemetry;

    /** Not in the constructor: phase() needs to see this session as the current one. */
    void begin(String className) {
      Thread t = new Thread(() -> run(className), "OpMode events");
      t.setDaemon(true);
      t.start();
    }

    private void run(String className) {
      String trouble = null;
      try {
        op = (OpMode) Class.forName(className).getDeclaredConstructor().newInstance();
        op.hardwareMap = hardware;
        op.gamepad1 = new Gamepad();
        op.gamepad2 = new Gamepad();
        op.internalOpModeServices = this;
        op.internalInit();
        phase("init", null);
        boolean started = false, waiting = false;
        long begun = System.nanoTime();
        while (wanted != STOP && !op.opModeThreadFinished) {
          if (wanted == RUN && !started) {
            op.internalStart();
            started = true;
            phase("running", null);
          }
          if (!started && !waiting && waits(op, (System.nanoTime() - begun) / 1e9)) {
            waiting = true;
            phase("waiting", null);
          }
          JsonObject p = pad;
          if (p != null) op.newGamepadDataAvailable(gamepad(p), new Gamepad());
          op.internalOnEventLoopIteration();
          op.internalThrowOpModeExceptionIfPresent();
          Thread.sleep(5);
        }
        op.internalThrowOpModeExceptionIfPresent();
      } catch (Throwable e) {
        trouble = explain(e);
      }
      over = true;
      hardware.changed = true;
      phase("stopping", null);
      try {
        if (op != null && op.executorService != null) op.internalStop();
      } catch (Throwable e) {
        if (trouble == null) trouble = explain(e);
      }
      phase("stopped", trouble);
    }

    /**
     * Whether its initialization is over. The SDK does not say, so for a LinearOpMode this looks whether its thread is in
     * waitForStart(). One that waits in a loop of its own counts as ready after a while.
     */
    private static boolean waits(OpMode op, double seconds) {
      if (!(op instanceof LinearOpMode)) return seconds > 0.3;
      if (seconds > 3) return true;
      Thread[] all = new Thread[Thread.activeCount() + 10];
      int n = Thread.enumerate(all);
      for (int i = 0; i < n; i++) {
        if (!all[i].getName().startsWith("OpModeThread")) continue;
        for (StackTraceElement f : all[i].getStackTrace())
          if (f.getMethodName().equals("waitForStart") && f.getClassName().equals(LinearOpMode.class.getName())) return true;
      }
      return false;
    }

    private void phase(String name, String trouble) {
      if (session != this) return; // the next one has already begun
      say(
          "phase",
          o -> {
            o.addProperty("p", name);
            if (trouble != null) o.addProperty("e", trouble);
          });
    }

    /** What went wrong, and the line of the team's code where it did. */
    private static String explain(Throwable e) {
      while (e.getCause() != null
          && (e instanceof java.lang.reflect.InvocationTargetException || e instanceof ExceptionInInitializerError))
        e = e.getCause();
      String said = e.getMessage() == null ? "" : e.getMessage();
      String text = e instanceof IllegalArgumentException && !said.isEmpty() ? said : e.getClass().getSimpleName() + (said.isEmpty() ? "" : ": " + said);
      for (StackTraceElement f : e.getStackTrace())
        if (!f.getClassName().matches("(java|javax|jdk|sun|com\\.qualcomm|com\\.google|android)\\..*|org\\.firstinspires\\.ftc\\.(robotcore|vision)\\..*|com\\.pedropathing\\..*"))
          return text + "\n" + f.getFileName() + ", line " + f.getLineNumber();
      return text;
    }

    private static Gamepad gamepad(JsonObject p) {
      Gamepad g = new Gamepad();
      for (Map.Entry<String, JsonElement> e : p.entrySet())
        try {
          Field f = Gamepad.class.getField(e.getKey());
          if (f.getType() == boolean.class) f.setBoolean(g, e.getValue().getAsBoolean());
          else f.setFloat(g, e.getValue().getAsFloat());
        } catch (ReflectiveOperationException ignored) {
          // a button that this version of the SDK does not have
        }
      // the PlayStation names of the same buttons
      g.cross = g.a;
      g.circle = g.b;
      g.square = g.x;
      g.triangle = g.y;
      g.share = g.back;
      g.options = g.start;
      g.ps = g.guide;
      return g;
    }

    @Override
    public void refreshUserTelemetry(TelemetryMessage t, double seconds) {
      long now = System.nanoTime();
      if (t == null || now - lastTelemetry < 50_000_000L) return; // 20 a second is plenty to read
      lastTelemetry = now;
      JsonArray lines = new JsonArray();
      for (Map.Entry<String, String> e : t.getDataStrings().entrySet())
        for (String line : e.getValue().split("\n")) lines.add(new JsonPrimitive(line.replace("\0", "")));
      say("tel", o -> o.add("l", lines));
    }

    @Override
    public void requestOpModeStop(OpMode o) {
      wanted = STOP;
    }
  }

  /** What the team prints. A program that prints all the time must not drown everything else. */
  private static class LogLines extends OutputStream {
    private final ByteArrayOutputStream line = new ByteArrayOutputStream();
    private long second;
    private int lines;

    @Override
    public synchronized void write(int b) {
      if (b != '\n') {
        if (b != '\r') line.write(b);
        return;
      }
      String text = new String(line.toByteArray(), StandardCharsets.UTF_8);
      line.reset();
      long now = System.currentTimeMillis() / 1000;
      if (now != second) {
        second = now;
        lines = 0;
      }
      if (++lines <= 40) say("log", o -> o.addProperty("x", text));
    }
  }
}
