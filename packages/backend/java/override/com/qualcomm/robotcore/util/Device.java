package com.qualcomm.robotcore.util;
public class Device {
  public static java.lang.String TAG ;
  public static java.lang.String MANUFACTURER_REV ;
  public static java.lang.String MANUFACTURER_MOTOROLA ;
  public static java.lang.String MODEL_E5_PLAY ;
  public static java.lang.String MODEL_E5_XT1920DL ;
  public static java.lang.String MODEL_E4 ;

  public static boolean isMotorola() { return false; }
  public static boolean isRevDriverHub() { return false; }
  public static boolean deviceHasBackButton() { return false; }
  public static boolean phoneImplementsAggressiveWifiScanning() { return false; }
  public static boolean wifiP2pRemoteChannelChangeWorks() { return false; }
  public static boolean isRevControlHub() { return true; }
  public static java.lang.String getSerialNumber() throws com.qualcomm.robotcore.util.AndroidSerialNumberNotFoundException { return "simulator"; }
  public static java.lang.String getSerialNumberOrUnknown() { return "simulator"; }
}
