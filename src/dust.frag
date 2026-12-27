#version 300 es
precision highp float;
in vec3 tint;
in vec2 axis;
in float stretch, diameter;
out vec4 result;
void main(){
    vec2 p=(gl_PointCoord-.5)*diameter;
    vec2 d=vec2(dot(p,axis)/stretch,dot(p,vec2(-axis.y,axis.x)));
    result=vec4(tint*exp(-1.85*dot(d,d)),0.);
}
