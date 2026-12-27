#version 300 es
precision highp float;
in vec3 tint;
out vec4 result;
void main(){
    vec2 q=gl_PointCoord-.5;
    float r=dot(q,q);
    result=vec4(tint*(exp(-34.*r)+.12*exp(-12.*r)),0.);
}
