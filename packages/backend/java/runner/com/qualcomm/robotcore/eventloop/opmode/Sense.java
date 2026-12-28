package com.qualcomm.robotcore.eventloop.opmode;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** What the simulator last said about the robot. */
class Sense {
  /** Ticks and ticks/s of each motor, the way its shaft turns. */
  private final Map<String, double[]> motors = new ConcurrentHashMap<>();
  /** Metres and radians in the field's frame; the heading does not jump at half a turn. */
  volatile double x, y, heading, vx, vy, spin;
  volatile double battery = 12;

  int position(String name) {
    double[] m = motors.get(name);
    return m == null ? 0 : (int) Math.round(m[0]);
  }

  double velocity(String name) {
    double[] m = motors.get(name);
    return m == null ? 0 : Math.round(m[1]);
  }

  /** Reset here at once: the code may read it before the simulator has answered. */
  void zero(String name) {
    motors.put(name, new double[] {0, 0});
  }

  void read(JsonObject o) {
    for (Map.Entry<String, JsonElement> e : o.getAsJsonObject("m").entrySet()) {
      JsonArray v = e.getValue().getAsJsonArray();
      // an answer from before the last reset would bring the old position back for a moment
      if (v.get(2).getAsInt() == SimHardware.resets.getOrDefault(e.getKey(), 0))
        motors.put(e.getKey(), new double[] {v.get(0).getAsDouble(), v.get(1).getAsDouble()});
    }
    JsonArray p = o.getAsJsonArray("p");
    x = p.get(0).getAsDouble();
    y = p.get(1).getAsDouble();
    double turn = p.get(2).getAsDouble() - heading;
    heading += Math.atan2(Math.sin(turn), Math.cos(turn));
    vx = p.get(3).getAsDouble();
    vy = p.get(4).getAsDouble();
    spin = p.get(5).getAsDouble();
    battery = o.get("b").getAsDouble();
  }
}
