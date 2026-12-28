package com.qualcomm.robotcore.eventloop.opmode;

import com.qualcomm.hardware.limelightvision.*;
import org.firstinspires.ftc.robotcore.internal.usb.EthernetOverUsbSerialNumber;

/** A Limelight that is plugged in and never sees anything. It has no result at all, as the real one before its first picture. */
class SimLimelight extends Limelight3A {
  private volatile boolean running;

  SimLimelight(String name) {
    super(EthernetOverUsbSerialNumber.fromIpAddress("127.0.0.1", "simulated"), name, java.net.InetAddress.getLoopbackAddress());
  }

  @Override public synchronized void start() { running = true; }
  @Override public synchronized void pause() { running = false; }
  @Override public synchronized void stop() { running = false; }
  @Override public void shutdown() { running = false; }
  @Override public void close() {}
  @Override public boolean isRunning() { return running; }
  @Override public boolean isConnected() { return true; }
  @Override public long getTimeSinceLastUpdate() { return 0; }
  @Override public LLResult getLatestResult() { return null; }
  @Override public LLStatus getStatus() { return new LLStatus(); }
  @Override public boolean pipelineSwitch(int i) { return true; }
  @Override public boolean reloadPipeline() { return true; }
  @Override public boolean updateRobotOrientation(double yaw) { return true; }
  @Override public boolean updatePythonInputs(double[] v) { return true; }
  @Override public boolean captureSnapshot(String name) { return false; }
  @Override public String getConnectionInfo() { return "simulated"; }
}
