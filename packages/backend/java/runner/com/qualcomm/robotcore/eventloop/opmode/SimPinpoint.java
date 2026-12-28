package com.qualcomm.robotcore.eventloop.opmode;

import com.qualcomm.hardware.gobilda.GoBildaPinpointDriver;
import com.qualcomm.robotcore.hardware.I2cDeviceSynchSimple;
import org.firstinspires.ftc.robotcore.external.navigation.*;

/**
 * goBILDA's odometry computer. It knows exactly where the robot is: offsets, directions and pods only matter on a real one.
 * Like the real one it starts at 0, 0, 0 wherever the robot stands, and update() is what reads it.
 */
class SimPinpoint extends GoBildaPinpointDriver {
  /** Where it was told that it is, m and rad, and where the robot really was then. */
  private double x0, y0, h0, atX, atY, atH;
  private double x, y, h, vx, vy, spin;

  SimPinpoint() {
    super(SimHardware.fake(I2cDeviceSynchSimple.class, (p, m, a) -> m.getReturnType() == byte[].class ? new byte[64] : null), false);
    resetPosAndIMU();
  }

  @Override protected synchronized boolean doInitialize() { return true; }

  @Override
  public void update() {
    Sense s = Runner.sense;
    double c = Math.cos(h0 - atH), n = Math.sin(h0 - atH);
    double dx = s.x - atX, dy = s.y - atY;
    x = x0 + c * dx - n * dy;
    y = y0 + n * dx + c * dy;
    h = h0 + s.heading - atH;
    vx = c * s.vx - n * s.vy;
    vy = n * s.vx + c * s.vy;
    spin = s.spin;
    try {
      Thread.sleep(SimHardware.WRITE_MS);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  @Override public void update(ReadData d) { update(); }

  private void place(double x, double y, double h) {
    Sense s = Runner.sense;
    x0 = x;
    y0 = y;
    h0 = h;
    atX = s.x;
    atY = s.y;
    atH = s.heading;
    this.x = x;
    this.y = y;
    this.h = h;
  }

  @Override
  public void setPosition(Pose2D p) {
    place(p.getX(DistanceUnit.METER), p.getY(DistanceUnit.METER), p.getHeading(AngleUnit.RADIANS));
  }

  @Override public void setPosX(double v, DistanceUnit u) { place(u.toMeters(v), y, h); }
  @Override public void setPosY(double v, DistanceUnit u) { place(x, u.toMeters(v), h); }
  @Override public void setHeading(double v, AngleUnit u) { place(x, y, u.toRadians(v)); }
  @Override public void resetPosAndIMU() { place(0, 0, 0); }
  @Override public void recalibrateIMU() {}
  @Override public void setOffsets(double a, double b, DistanceUnit u) {}
  @Override public void setEncoderDirections(EncoderDirection a, EncoderDirection b) {}
  @Override public void setEncoderResolution(GoBildaOdometryPods p) {}
  @Override public void setEncoderResolution(double d, DistanceUnit u) {}
  @Override public void setYawScalar(double s) {}

  @Override public int getDeviceID() { return 1; }
  @Override public int getDeviceVersion() { return 1; }
  @Override public String getDeviceName() { return "simulated goBILDA Pinpoint"; }
  @Override public DeviceStatus getDeviceStatus() { return DeviceStatus.READY; }
  @Override public int getLoopTime() { return 650; }
  @Override public double getFrequency() { return 1540; }
  @Override public double getPosX(DistanceUnit u) { return u.fromMeters(x); }
  @Override public double getPosY(DistanceUnit u) { return u.fromMeters(y); }
  @Override public double getVelX(DistanceUnit u) { return u.fromMeters(vx); }
  @Override public double getVelY(DistanceUnit u) { return u.fromMeters(vy); }
  @Override public double getHeading(AngleUnit u) { return u.fromRadians(h); }
  @Override public double getHeading(UnnormalizedAngleUnit u) { return u.fromRadians(h); }
  @Override public double getHeadingVelocity(UnnormalizedAngleUnit u) { return u.fromRadians(spin); }

  @Override
  public Pose2D getPosition() {
    return new Pose2D(DistanceUnit.METER, x, y, AngleUnit.RADIANS, AngleUnit.RADIANS.normalize(h));
  }
}
