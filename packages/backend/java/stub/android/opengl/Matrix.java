package android.opengl;
/** 4x4, column by column, as OpenGL ES has them. */
public class Matrix {
  public static void setIdentityM(float[] m,int o){ for(int i=0;i<16;i++)m[o+i]=i%5==0?1:0; }
  public static void multiplyMM(float[] r,int ro,float[] a,int ao,float[] b,int bo){ float[] t=new float[16]; for(int c=0;c<4;c++)for(int w=0;w<4;w++){float s=0;for(int k=0;k<4;k++)s+=a[ao+k*4+w]*b[bo+c*4+k];t[c*4+w]=s;} System.arraycopy(t,0,r,ro,16); }
  public static void multiplyMV(float[] r,int ro,float[] a,int ao,float[] v,int vo){ float[] t=new float[4]; for(int w=0;w<4;w++){float s=0;for(int k=0;k<4;k++)s+=a[ao+k*4+w]*v[vo+k];t[w]=s;} System.arraycopy(t,0,r,ro,4); }
  public static void transposeM(float[] r,int ro,float[] a,int ao){ float[] t=new float[16]; for(int i=0;i<4;i++)for(int j=0;j<4;j++)t[i*4+j]=a[ao+j*4+i]; System.arraycopy(t,0,r,ro,16); }
  public static void setRotateM(float[] m,int o,float deg,float x,float y,float z){ double a=Math.toRadians(deg),c=Math.cos(a),s=Math.sin(a),l=Math.sqrt(x*x+y*y+z*z); x/=l;y/=l;z/=l; double k=1-c; double[] r={x*x*k+c,y*x*k+z*s,x*z*k-y*s,0,x*y*k-z*s,y*y*k+c,y*z*k+x*s,0,x*z*k+y*s,y*z*k-x*s,z*z*k+c,0,0,0,0,1}; for(int i=0;i<16;i++)m[o+i]=(float)r[i]; }
  public static void rotateM(float[] m,int o,float d,float x,float y,float z){ float[] r=new float[16]; setRotateM(r,0,d,x,y,z); multiplyMM(m,o,m,o,r,0); }
  public static void rotateM(float[] n,int no,float[] m,int o,float d,float x,float y,float z){ float[] r=new float[16]; setRotateM(r,0,d,x,y,z); multiplyMM(n,no,m,o,r,0); }
  public static void translateM(float[] m,int o,float x,float y,float z){ for(int i=0;i<4;i++)m[o+12+i]+=m[o+i]*x+m[o+4+i]*y+m[o+8+i]*z; }
  public static void scaleM(float[] m,int o,float x,float y,float z){ for(int i=0;i<4;i++){m[o+i]*=x;m[o+4+i]*=y;m[o+8+i]*=z;} }
  public static boolean invertM(float[] r,int ro,float[] a,int ao){ double[][] g=new double[4][8]; for(int i=0;i<4;i++){for(int j=0;j<4;j++)g[i][j]=a[ao+j*4+i]; g[i][4+i]=1;} for(int c=0;c<4;c++){int p=c;for(int i=c;i<4;i++)if(Math.abs(g[i][c])>Math.abs(g[p][c]))p=i; if(g[p][c]==0)return false; double[] t=g[c];g[c]=g[p];g[p]=t; double d=g[c][c]; for(int j=0;j<8;j++)g[c][j]/=d; for(int i=0;i<4;i++)if(i!=c){double f=g[i][c];for(int j=0;j<8;j++)g[i][j]-=f*g[c][j];}} for(int i=0;i<4;i++)for(int j=0;j<4;j++)r[ro+j*4+i]=(float)g[i][4+j]; return true; }
}
