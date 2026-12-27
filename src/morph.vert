#version 300 es
precision highp float;
layout(location=0) in vec3 origin;
layout(location=1) in vec3 fromColor;
layout(location=2) in vec3 target;
layout(location=3) in vec3 toColor;
uniform vec2 viewport;
uniform float progress;
out vec3 tint;

void main(){
    float id=float(gl_VertexID);
    vec3 seed=fract(vec3(id)*vec3(.1031,.1030,.0973));
    seed+=dot(seed,seed.yzx+33.33);
    seed=fract((seed.xxy+seed.yzz)*seed.zyx);
    // Neighbouring packets lift off together, with a little individual scatter.
    float delay=.12*seed.x+.09*(1.+sin(origin.y*9.+origin.z*6.));
    float t=smoothstep(delay,delay+.70,progress);
    float arc=4.*t*(1.-t);
    vec3 p=mix(origin,target,t);
    vec3 curl=sin(p.yzx*11.+p.zxy*5.+vec3(0.,2.,4.)+2.*t);
    p+=arc*(.059*curl+.105*(seed-.5)*seed.z);
    p.xy*=1.+.22*arc;
    float a=arc*(.51+.48*p.z);
    p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
    float side=min(viewport.x,viewport.y);
    gl_Position=vec4(1.132*side*p.xy/viewport,0.,1.);
    float depth=clamp(1.-.6*p.z,.65,1.4);
    float size=max(1.25,side*.00265)*depth*(.7+seed.y*seed.y);
    gl_PointSize=ceil(size*2.);
    float light=(.085+.38*pow(seed.y,10.))*(1.+.48*arc);
    tint=pow(mix(fromColor,toColor,t),vec3(1.65))*light*min(1.,pow(side/520.,2.));
}
