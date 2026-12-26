#version 300 es
precision highp float;
in vec3 tint;
in float power, radius, flare;
out vec4 result;
void main(){
    vec2 xy=abs(gl_PointCoord-.5)*radius;
    float r=length(xy);
    float lum=exp(-1.1*r*r);
    if(flare>0.){
        float beam=exp(-7.*min(xy.x,xy.y)-.153*r);
        lum+=flare*(.36*beam+.23*exp(-r*.42)+.048*exp(-r*.15))*(1.-smoothstep(12.,16.,r));
    }
    result=vec4(tint*power*lum,0.);
}
