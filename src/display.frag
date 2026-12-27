#version 300 es
precision highp float;
uniform sampler2D frame;
uniform bool snapshot;
uniform float gain;
uniform float blur, exposure, bloom;
in vec2 uv;
out vec4 result;
vec3 readColor(vec2 st,float level){
    vec3 e=textureLod(frame,st,level).rgb;
    return e*e/max(vec3(.01),1.-e*e);
}
void main(){
    if(snapshot){result=vec4(texture(frame,uv).rgb*gain,1.);return;}
    vec3 c=readColor(uv,0.);
    vec3 halo=vec3(0.);
    for(int i=0;i<8;i++){
        float angle=float(i)*2.39996;
        vec2 offset=vec2(cos(angle),sin(angle))*sqrt(float(i)+.5)*.85/vec2(textureSize(frame,0));
        halo+=readColor(uv+offset*exp2(blur),blur);
    }
    c+=halo*bloom;
    vec3 mapped=1.-exp(-c*exposure);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
    result=vec4((pow(mapped,vec3(.496))+grain*.005)*gain,1);
}
