#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 style;
uniform vec2 span, pan;
uniform mat3 basis;
uniform bool flying;
uniform vec3 eye;
uniform float pixels, gain;
uniform sampler2D frame;
out vec3 tint;
out float power, radius, flare;
void main(){
    vec3 p=(flying ? pos-eye : pos)*basis;
    float forward=p.z;
    if(flying){
        if(forward<=.002){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        p.xy/=forward;
    }
    vec2 st=(p.xy+pan)/span;
    gl_Position=vec4(2.*st,0.,1.);
    float tr=textureLod(frame,st+.5,0.).a;
    float depth=mix(tr,1.,smoothstep(-.28,.26,-p.z));
    tint=mix(vec3(.58,.79,1.),vec3(1.,.74,.53),style.y);
    power=style.x*depth*gain;
    if(flying)power*=smoothstep(.002,.04,forward);
    flare=style.z;
    radius=max(.53,pixels*(.40+.42*style.x+1.12*flare));
    gl_PointSize=ceil(radius*(flare>0.?32.:6.));
    radius=gl_PointSize/radius;
}
