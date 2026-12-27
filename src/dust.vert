#version 300 es
precision highp float;
precision highp sampler3D;
layout(location=0) in vec3 startPoint;
layout(location=1) in vec3 endPoint;
uniform mat3 basis;
uniform vec2 span, pan;
uniform sampler3D oldField, field;
uniform int oldScene, scene;
uniform float progress, pixels;
out vec3 tint;
out vec2 axis;
out float stretch, diameter;

vec3 hue(vec4 v, int index){
    vec3 c=v.rgb;
    if(index==0){
        float warm=v.r*(.1+2.*v.b), cool=v.g+.4*v.a;
        c=warm*vec3(1.,.55,.32)+cool*vec3(.12,.62,1.);
    }
    return mix(vec3(1.),c/max(.0001,max(c.r,max(c.g,c.b))),.87);
}

void main(){
    // Three grains follow each flow tracer with different drag and lift.
    float id=float(gl_VertexID*3+gl_InstanceID);
    vec3 seed=fract(vec3(id)*vec3(.1031,.1030,.0973));
    seed+=dot(seed,seed.yzx+33.33);
    seed=fract((seed.xxy+seed.yzz)*seed.zyx);
    float t=progress+progress*(1.-progress)*1.45*(seed.x-.5);
    float arc=4.*t*(1.-t);
    vec3 p=mix(startPoint,endPoint,t);
    vec3 bend=-.0275*sin(p.yzx*11.+p.zxy*6.)+.11*(seed-.5)*seed.z;
    vec3 pos=(p-.5+arc*bend)*basis;
    gl_Position=vec4(2.*(pos.xy+pan)/span,0.,1.);

    vec2 velocity=((endPoint-startPoint+4.*(1.-2.*t)*bend)*basis).xy;
    float speed=length(velocity);
    axis=speed>.0001?vec2(velocity.x,-velocity.y)/speed:vec2(1.,0.);
    stretch=1.+min(3.4,speed*9.)*arc;
    float bright=pow(seed.y,6.);
    float radius=max(.62,pixels*(.65+.48*bright))*clamp(1.-.55*pos.z,.6,1.4);
    gl_PointSize=ceil(4.*radius*stretch);
    diameter=gl_PointSize/radius;
    vec3 a=hue(textureLod(oldField,startPoint,0.),oldScene);
    vec3 b=hue(textureLod(field,endPoint,0.),scene);
    tint=mix(a,b,t)*(.26+.78*bright)*arc*min(1.,pixels)/sqrt(stretch);
}
