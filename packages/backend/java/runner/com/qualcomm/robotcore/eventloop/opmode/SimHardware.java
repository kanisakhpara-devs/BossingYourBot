package com.qualcomm.robotcore.eventloop.opmode;

import com.qualcomm.robotcore.hardware.*;
import com.qualcomm.robotcore.hardware.configuration.typecontainers.MotorConfigurationType;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.util.LinkedHashMap;
import java.util.Map;
import org.firstinspires.ftc.robotcore.external.navigation.*;

/**
 * A HardwareMap that makes each device when the code first asks for it, whatever its name: which motor of the robot it
 * is gets decided in the app. FIRST's own DcMotorImplEx, ServoImpl and so on sit on top, so directions, limits and run
 * modes are theirs; only the controllers underneath are ours.
 */
class SimHardware extends HardwareMap {
  /**
   * ASSUMPTION: about how long a command to a Control Hub takes. Code that talks to the hardware too much is slow on a
   * robot, so it has to be slow here.
   */
  static final int WRITE_MS = 2;
  static final int READ_MS = 1;

  static class Motor {
    volatile DcMotor.RunMode mode = DcMotor.RunMode.RUN_WITHOUT_ENCODER;
    volatile double power;
    /** ticks/s from setVelocity; null when the power decides. */
    volatile Double velocity;
    volatile int target;
    volatile DcMotor.ZeroPowerBehavior zero = DcMotor.ZeroPowerBehavior.BRAKE;
    volatile boolean enabled = true;
    volatile int tolerance = 5;
    /** The hub's own defaults for a goBILDA motor. */
    volatile PIDFCoefficients speed = new PIDFCoefficients(10, 3, 0, 0);
    volatile PIDFCoefficients position = new PIDFCoefficients(10, 0, 0, 0);
    volatile MotorConfigurationType type;
  }

  /** How often each encoder has been reset. It only grows, so the simulator sees every reset, also of the next OpMode. */
  static final Map<String, Integer> resets = new java.util.concurrent.ConcurrentHashMap<>();

  final Map<String, Motor> motors = new java.util.concurrent.ConcurrentSkipListMap<>();
  /** 0 to 1 for a servo; -1 to 1 for a continuous one. */
  final Map<String, Double> servos = new java.util.concurrent.ConcurrentSkipListMap<>();
  final Map<String, Double> spinning = new java.util.concurrent.ConcurrentSkipListMap<>();
  volatile boolean changed = true;
  private final Map<String, HardwareDevice> made = new LinkedHashMap<>();

  SimHardware() {
    super(new android.app.Activity(), null); // hardwareMap.appContext
    dcMotor = named(DcMotor.class);
    servo = named(Servo.class);
    crservo = named(CRServo.class);
    touchSensor = named(TouchSensor.class);
    digitalChannel = named(DigitalChannel.class);
    analogInput = named(AnalogInput.class);
    colorSensor = named(ColorSensor.class);
    voltageSensor.put("Control Hub", battery());
  }

  /** hardwareMap.dcMotor.get("name"), the older way. */
  private <D extends HardwareDevice> DeviceMapping<D> named(final Class<D> type) {
    return new DeviceMapping<D>(type) {
      @Override
      public D get(String name) {
        return SimHardware.this.get(type, name);
      }
    };
  }

  @Override
  public <T> T get(Class<? extends T> type, String name) {
    T device = tryGet(type, name);
    if (device == null)
      throw new IllegalArgumentException(
          "The simulator has no " + type.getSimpleName() + " yet, and this code asks for one called \"" + name + "\".");
    return device;
  }

  @Override
  public HardwareDevice get(String name) {
    return made.containsKey(name) ? made.get(name) : tryGet(DcMotorEx.class, name);
  }

  @Override
  public synchronized <T> T tryGet(Class<? extends T> type, String name) {
    String id = type.isAssignableFrom(DcMotorImplEx.class) && type != HardwareDevice.class ? name : type.getName() + "/" + name;
    HardwareDevice d = made.get(id);
    if (d == null) {
      d = make(type, name.trim());
      if (d == null) return null;
      made.put(id, d);
      changed = true;
    }
    return type.cast(d);
  }

  private HardwareDevice make(Class<?> type, String name) {
    if (DcMotorSimple.class.isAssignableFrom(type) && type.isAssignableFrom(DcMotorImplEx.class)) return motor(name);
    if (CRServo.class.isAssignableFrom(type) && type.isAssignableFrom(CRServoImplEx.class)) {
      spinning.put(name, 0.0);
      return new CRServoImplEx(servoController(name, spinning), 0, servoType());
    }
    if (Servo.class.isAssignableFrom(type) && type.isAssignableFrom(ServoImplEx.class)) {
      servos.put(name, Double.NaN); // it stays where it is until the code moves it
      return new ServoImplEx(servoController(name, servos), 0, servoType());
    }
    if (type == IMU.class) return imu();
    if (type == VoltageSensor.class) return battery();
    if (type.getName().equals("com.qualcomm.hardware.gobilda.GoBildaPinpointDriver")) return new SimPinpoint();
    if (type.getSimpleName().equals("Limelight3A")) return new SimLimelight(name);
    // a sensor that is not simulated: it answers, but always the same
    if (type.isInterface()) return (HardwareDevice) fake(type, (p, m, a) -> null);
    return null;
  }

  private static com.qualcomm.robotcore.hardware.configuration.typecontainers.ServoConfigurationType servoType() {
    return new com.qualcomm.robotcore.hardware.configuration.typecontainers.ServoConfigurationType();
  }

  private static void hubTakes(int ms) {
    try {
      Thread.sleep(ms);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt(); // Stop was pressed: the OpMode notices by itself
    }
  }

  private DcMotorImplEx motor(final String name) {
    final Motor o = new Motor();
    MotorConfigurationType t = new MotorConfigurationType();
    t.setTicksPerRev(537.7);
    t.setMaxRPM(312);
    t.setGearing(19.2);
    t.setAchieveableMaxRPMFraction(0.85);
    t.setOrientation(Rotation.CW);
    o.type = t;
    motors.put(name, o);
    resets.putIfAbsent(name, 0);
    DcMotorControllerEx hub = fake(DcMotorControllerEx.class, (proxy, m, a) -> motorCall(name, o, m, a));
    return new DcMotorImplEx(hub, 0, DcMotorSimple.Direction.FORWARD, t);
  }

  private void write() {
    changed = true;
    hubTakes(WRITE_MS);
  }

  private Object motorCall(String name, Motor o, Method m, Object[] a) {
    switch (m.getName()) {
      case "setMotorPower": {
        double p = (Double) a[1];
        // the SDK does not send the same power twice
        if (p == o.power && o.velocity == null) return null;
        o.power = p;
        o.velocity = null;
        write();
        return null;
      }
      case "getMotorPower":
        return o.power;
      case "setMotorMode": {
        DcMotor.RunMode mode = ((DcMotor.RunMode) a[1]).migrate();
        if (mode == o.mode && mode != DcMotor.RunMode.STOP_AND_RESET_ENCODER) return null;
        o.mode = mode;
        o.velocity = null;
        if (mode == DcMotor.RunMode.STOP_AND_RESET_ENCODER) {
          resets.merge(name, 1, Integer::sum);
          Runner.sense.zero(name);
          o.power = 0;
        }
        write();
        return null;
      }
      case "getMotorMode":
        return o.mode;
      case "setMotorVelocity": {
        double v = (Double) a[1];
        if (a.length > 2) v = ((AngleUnit) a[2]).toRadians(v) / (2 * Math.PI) * o.type.getTicksPerRev();
        if (o.mode != DcMotor.RunMode.RUN_TO_POSITION) o.mode = DcMotor.RunMode.RUN_USING_ENCODER;
        if (o.velocity != null && o.velocity == v) return null;
        o.velocity = v;
        write();
        return null;
      }
      case "getMotorVelocity": {
        hubTakes(READ_MS);
        double v = Runner.sense.velocity(name);
        return a.length > 1 ? ((AngleUnit) a[1]).fromRadians(v / o.type.getTicksPerRev() * 2 * Math.PI) : v;
      }
      case "getMotorCurrentPosition":
        hubTakes(READ_MS);
        return Runner.sense.position(name);
      case "setMotorTargetPosition":
        o.target = (Integer) a[1];
        if (a.length > 2) o.tolerance = (Integer) a[2];
        write();
        return null;
      case "getMotorTargetPosition":
        return o.target;
      case "isBusy":
        hubTakes(READ_MS);
        return o.mode == DcMotor.RunMode.RUN_TO_POSITION
            && Math.abs(o.target - Runner.sense.position(name)) > o.tolerance;
      case "setMotorZeroPowerBehavior":
        o.zero = (DcMotor.ZeroPowerBehavior) a[1];
        write();
        return null;
      case "getMotorZeroPowerBehavior":
        return o.zero;
      case "getMotorPowerFloat":
        return o.power == 0 && o.zero == DcMotor.ZeroPowerBehavior.FLOAT;
      case "getMotorType":
        return o.type;
      case "setMotorType":
        o.type = (MotorConfigurationType) a[1];
        return null;
      case "setMotorEnable":
      case "setMotorDisable":
        o.enabled = m.getName().endsWith("Enable");
        write();
        return null;
      case "isMotorEnabled":
        return o.enabled;
      case "setPIDFCoefficients":
      case "setPIDCoefficients": {
        PIDFCoefficients k =
            a[2] instanceof PIDFCoefficients
                ? new PIDFCoefficients((PIDFCoefficients) a[2])
                : new PIDFCoefficients(((PIDCoefficients) a[2]).p, ((PIDCoefficients) a[2]).i, ((PIDCoefficients) a[2]).d, 0);
        if (a[1] == DcMotor.RunMode.RUN_TO_POSITION) o.position = k;
        else o.speed = k;
        write();
        return null;
      }
      case "getPIDFCoefficients":
        return a[1] == DcMotor.RunMode.RUN_TO_POSITION ? o.position : o.speed;
      case "getPIDCoefficients": {
        PIDFCoefficients k = a[1] == DcMotor.RunMode.RUN_TO_POSITION ? o.position : o.speed;
        return new PIDCoefficients(k.p, k.i, k.d);
      }
      default:
        return null;
    }
  }

  private ServoControllerEx servoController(final String name, final Map<String, Double> to) {
    return fake(
        ServoControllerEx.class,
        (proxy, m, a) -> {
          switch (m.getName()) {
            case "setServoPosition": {
              // a continuous servo's power arrives as a position: 0 is full reverse, 1 is full forward
              double v = to == spinning ? (Double) a[1] * 2 - 1 : (Double) a[1];
              if (Double.valueOf(v).equals(to.get(name))) return null;
              to.put(name, v);
              write();
              return null;
            }
            case "getServoPosition": {
              double v = to.get(name);
              return Double.isNaN(v) ? 0.5 : to == spinning ? (v + 1) / 2 : v;
            }
            case "getPwmStatus":
              return ServoController.PwmStatus.ENABLED;
            case "getServoPwmRange":
              return new PwmControl.PwmRange(600, 2400);
            case "isServoPwmEnabled":
              return true;
            default:
              return null;
          }
        });
  }

  private static VoltageSensor battery() {
    return fake(VoltageSensor.class, (p, m, a) -> m.getName().equals("getVoltage") ? Runner.sense.battery : null);
  }

  private static IMU imu() {
    final double[] zero = {0};
    return fake(
        IMU.class,
        (p, m, a) -> {
          Sense s = Runner.sense;
          switch (m.getName()) {
            case "initialize":
              zero[0] = s.heading;
              return true;
            case "resetYaw":
              zero[0] = s.heading;
              return null;
            case "getRobotYawPitchRollAngles":
              hubTakes(WRITE_MS);
              return new YawPitchRollAngles(
                  AngleUnit.RADIANS, AngleUnit.RADIANS.normalize(s.heading - zero[0]), 0, 0, System.nanoTime());
            case "getRobotOrientation":
              hubTakes(WRITE_MS);
              return new Orientation(
                      AxesReference.INTRINSIC, AxesOrder.ZYX, AngleUnit.RADIANS, (float) (s.heading - zero[0]), 0, 0, System.nanoTime())
                  .toAxesReference((AxesReference) a[0])
                  .toAxesOrder((AxesOrder) a[1])
                  .toAngleUnit((AngleUnit) a[2]);
            case "getRobotOrientationAsQuaternion": {
              double half = (s.heading - zero[0]) / 2;
              return new Quaternion((float) Math.cos(half), 0, 0, (float) Math.sin(half), System.nanoTime());
            }
            case "getRobotAngularVelocity":
              hubTakes(WRITE_MS);
              return new AngularVelocity(AngleUnit.RADIANS, 0, 0, (float) s.spin, System.nanoTime()).toAngleUnit((AngleUnit) a[0]);
            default:
              return null;
          }
        });
  }

  /** An object of an interface whose methods are answered by `answers`; a null answer becomes a harmless value. */
  @SuppressWarnings("unchecked")
  static <T> T fake(final Class<T> type, final InvocationHandler answers) {
    Class<?>[] all = HardwareDevice.class.isAssignableFrom(type) ? new Class<?>[] {type} : new Class<?>[] {type, HardwareDevice.class};
    return (T)
        Proxy.newProxyInstance(
            SimHardware.class.getClassLoader(),
            all,
            (proxy, m, a) -> {
              if (m.getDeclaringClass() == Object.class) {
                if (m.getName().equals("equals")) return proxy == a[0];
                if (m.getName().equals("hashCode")) return System.identityHashCode(proxy);
                return "simulated " + type.getSimpleName();
              }
              Object r = answers.invoke(proxy, m, a);
              return r != null ? r : harmless(m.getReturnType());
            });
  }

  private static Object harmless(Class<?> r) {
    if (r == void.class) return null;
    if (r.isPrimitive()) return java.lang.reflect.Array.get(java.lang.reflect.Array.newInstance(r, 1), 0);
    if (r == String.class) return "simulated";
    if (r.isEnum()) return r.getEnumConstants()[0];
    if (r.isInterface() || Modifier.isAbstract(r.getModifiers())) return null;
    try {
      return r.getDeclaredConstructor().newInstance();
    } catch (ReflectiveOperationException e) {
      return null;
    }
  }
}
