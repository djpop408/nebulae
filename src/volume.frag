#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field, detail, transport;
uniform float travel, gridSize;

vec3 traceGas(vec3 p){
    if(travel==0.) return p;
    vec4 flow=textureLod(transport,(p*(gridSize-1.)+.5)/gridSize,0.);
    vec3 shift=flow.xyz/(flow.w+.045);
    float arc=abs(travel)*(1.-abs(travel));
    vec3 roll=sin(p.yzx*11.+p.zxy*6.)*.11;
    return p+travel*shift+arc*roll;
}
uniform mat3 basis;
uniform bool flying;
uniform vec3 eye;
uniform int scene;
uniform vec3 flowPhase;

// Cross-axis shears in object space. Each component depends only on the
// other axes, so the displacement has zero divergence to first order.
vec3 advect(vec3 point){
    vec3 r=point-.5;
    vec3 turns=r.yzx*14.+r.zxy*6.;
    vec3 sweep=sin(turns+flowPhase)-sin(turns);
    vec3 eddy=r.zxy*31.-r.yzx*11.;
    vec3 drift=.006*sweep+.002*(sin(eddy-flowPhase.zxy)-sin(eddy));
    float strength=scene==0||scene==5?.58:1.;
    // Keep the shell outlines stable by favouring tangential movement.
    if(scene==1||scene==7||scene==8||scene==9){
        if(scene==9)r+=vec3(.048,-.048,0.);
        drift-=r*(dot(r,drift)/(.0001+dot(r,r)));
        strength=scene==9?.28:.66;
    }
    float edge=max(max(abs(r.x),abs(r.y)),abs(r.z));
    return point+drift*strength*(1.-smoothstep(.42,.5,edge));
}
uniform vec2 span, pan;
uniform float rate, rimScattering, offsetRay;
uniform bool fine;
in vec2 uv;
out vec4 result;

void main(){
    // Orthographic ray, clipped against all six faces.
    vec3 ro = basis * vec3((uv-.5)*span-pan, 0.);
    vec3 rd = basis[2];
    if(flying){
        rd=normalize(ro+rd);
        ro=eye;
    }
    vec3 inv = 1./mix(rd,vec3(.000001),lessThan(abs(rd),vec3(.000001)));
    vec3 t0 = (-.5-ro)*inv, t1 = (.5-ro)*inv;
    vec3 lo = min(t0,t1), hi = max(t0,t1);
    float a = max(lo.x,max(lo.y,lo.z));
    float b = min(hi.x,min(hi.y,hi.z));
    if(flying)a=max(a,0.);
    if(b<=a){result=vec4(0,0,0,1);return;}
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    jitter=fract(jitter+offsetRay);
    float ds=1./rate;
    vec3 color=vec3(0);
    float trans=1.;
    vec3 shell=vec3(0);
    vec3 source=scene==4 ? vec3(.066,-.04,0.) : vec3(0.);
    if(scene==9) source=vec3(-.048,.048,0.);
    if(scene==5) source=vec3(-.35,.67,.12);
    if(scene==7) source=vec3(-.116,.089,0.);
    if(scene==2) source=vec3(.55,-.72,-.44);
    vec3 p=ro+rd*(a+jitter*ds)+.5;
    for(int i=0;i<880;i++){
        if(a+(float(i)+jitter)*ds>b || trans<.007)break;
        vec3 gasPos=advect(traceGas(p));
        if(travel!=0. && any(greaterThan(abs(gasPos-.5),vec3(.5)))){p+=rd*ds;continue;}
        vec4 v=textureLod(field,gasPos,0.);
        vec3 samplePos=gasPos;
        float turbulence=0.;
        float fold=0.;
        if(v.r+v.g+v.a+(scene==0?0.:v.b)>.095){
            vec4 w=textureLod(detail,gasPos*4.13,0.)-.5;
            vec3 q=gasPos+(scene==0?.009:.014)*w.xyz;
            turbulence=w.a*2.9;
            if(fine || v.r+v.a>.17){
                vec4 t=textureLod(detail,gasPos.yzx*13.13+w.zxy*.083,0.)-.5;
                q+=.0029*t.xyz;
                turbulence+=t.a*2.45;
                if(fine)turbulence+=2.1*(textureLod(detail,gasPos*33.+t.xyz*.12,0.).a-.5);
            }
            if(scene!=0) {
                vec4 curl=textureLod(detail,gasPos*1.64+w.xyz*.055,0.)-.5;
                q+=curl.xyz*.018;
                fold=curl.a*3.7+w.r*1.35;
            }
            // Preserve fine branching strands and the thin inner shock front.
            if(scene==6 || scene==7){
                float warp=scene==6?.46:mix(.19,1.,smoothstep(.31,.35,length(gasPos-.5)));
                q=mix(gasPos,q,warp);
                turbulence*=sqrt(warp);
                fold*=sqrt(warp);
            }
            if(scene>=8){
                float warp=scene==8?.42:.12;
                q=mix(gasPos,q,warp);
                turbulence*=sqrt(warp);
                fold*=sqrt(warp);
            }
            samplePos=q;
            v=textureLod(field,q,0.);
        }
        v*=v;
        if(scene!=0){
            float density=v.a*64.;
            float clump=exp2(1.68*turbulence+1.32*fold-.58);
            // Erode wispy edges more than dense cores. Keep geometric rings intact.
            float structure=scene==9?0.:(scene==7||scene==8?.45:1.);
            float crest=.86*fold+.53*turbulence;
            float matter=smoothstep(.025,1.5,density);
            float erosion=structure*matter;
            float strand=exp2(-(fine?12.:8.)*abs(crest-.26));
            clump*=mix(1.,.24+2.2*smoothstep(-.2,.68,crest),erosion);
            float depth=ds*density*clump*(scene==2?1.22:1.76);
            float transmission=exp(-depth);
            // Integrate the emitting layer at its midpoint. Direct scattering
            // depends on each sample's angle to the illuminating star.
            vec3 toLight=source-(p-.5);
            float mu=dot(rd,toLight)*inversesqrt(dot(toLight,toLight)+.0001);
            float phase=(.82/(1.16-.8*mu))-.65;
            float litEdge=smoothstep(.35,9.,density);
            // Thin illuminated skins sit outside the more opaque, cold material.
            float skin=exp2(-.26*density*clump);
            float glow=exp2(1.52*turbulence+.95*fold-.38);
            glow*=mix(1.,.23+.78*smoothstep(-.22,.56,crest)+(fine?2.86:2.05)*strand,erosion);
            vec3 emission=v.rgb*32.*glow;
            // Estimate how much light reaches a fold through its neighbours.
            // The field stores square roots, so decode after spatial filtering.
            if(density>.18 && scene!=9){
                vec3 toward=toLight*inversesqrt(dot(toLight,toLight)+.0001);
                vec4 nearGas=textureLod(field,samplePos+.011*toward,1.);
                vec4 wideGas=textureLod(field,samplePos+.035*toward,3.);
                nearGas*=nearGas;
                wideGas*=wideGas;
                float cover=1.-exp(-4.*nearGas.a-5.*wideGas.a);
                float ridge=clamp(10.*(v.a-nearGas.a),-.54,.75);
                float relief=max(.19,1.+1.25*ridge-.83*cover);
                vec3 bounce=32.*(.10*nearGas.rgb+.14*wideGas.rgb);
                vec3 shaded=emission*relief+bounce*min(1.,density*.33)*(.4+cover)*sqrt(glow);
                emission=mix(emission,shaded,smoothstep(.18,1.,density));
                if(scene<=4)emission*=1.+.28*matter;
            }
            float weight=trans*ds*sqrt(transmission);
            color+=weight*emission*(1.-.85*litEdge);
            vec3 edgeColor=scene==1?vec3(1.,.75,.52):vec3(1.,.51,.26);
            if(scene==2)edgeColor=vec3(.33,.86,1.);
            if(scene==3)edgeColor=vec3(.69,.88,1.);
            if(scene==4)edgeColor=vec3(1.,.49,.21);
            if(scene==7 && length(p-.5)<.314)edgeColor=vec3(.23,.71,1.);
            if(scene==8)edgeColor=vec3(.26,1.,.84);
            float reflection=dot(v.rgb,vec3(10.));
            vec3 edge=emission+edgeColor*reflection*clump;
            shell+=weight*edge*litEdge*(.28+2.9*skin)*(1.+rimScattering*phase);
            trans*=transmission;
            p+=rd*ds;
            continue;
        }
        float dust=4.*v.r*exp2(turbulence*1.32);
        float gas=8.*v.g*exp2(turbulence*.84);
        float lit=3.*v.b;
        float haze=.45*v.a;
        // Emission from tenuous dust along the flanks, strongest near the tips.
        float h=(p.y+p.z-1.)*.7071;
        haze+=.068*dust*exp2(-7.*dust)*smoothstep(-.56,.26,h)*(.52+lit);
        float alpha=1.-exp2(-1.442695*ds*82.*dust);
        vec3 base=vec3(.0007,.00032,.00039)+vec3(.003,.0012,.0012)*min(1.,dust)*exp2(turbulence*1.02);
        vec3 fire=vec3(2.15,.82,.46)*(lit*exp2(1.46*turbulence-.78));
        vec3 diffuse=vec3(.017,.42,.77)*(.82*gas)+vec3(.53,.75,1.)*haze*13.8;
        shell+=trans*fire*alpha;
        color+=trans*(base*alpha + diffuse*ds);
        trans*=1.-alpha;
        p+=rd*ds;
    }
    // The upper light in the bake travels down the YZ diagonal.
    // Normalize the scattering phase to the opening camera angle.
    const vec3 toLight=vec3(0.,.70710678,.70710678);
    const float g=.35;
    float mu=clamp(dot(rd,toLight),-1.,1.);
    const float openingMu=-.15;
    float phase=pow((1.+g*g-2.*g*openingMu)/(1.+g*g-2.*g*mu),1.5);
    float rimGain=mix(1.,min(phase,2.2),rimScattering);
    if(scene==0)color+=shell*(.084+2.38*sqrt(trans)*rimGain);
    else if(scene==4)color+=shell*(.24+1.85*sqrt(trans));
    else color+=shell*(.15+1.68*sqrt(trans));
    // Encode linear radiance for a filterable 8-bit render target.
    result=vec4(sqrt(color/(1.+color)),trans);
}
