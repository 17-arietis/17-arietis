import {
  BufferGeometry,
  Float32BufferAttribute,
  Points,
  ShaderMaterial,
  Vector3,
} from "three";

// Screen-sized discs remain legible at a wide field of view; coordinates still
// come from the ephemeris. The Moon's illuminated side faces the Sun.
export function createSolarDisc(body, pixelRatio) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      size: { value: body.id === "sun" ? 48 : 24 },
      pixelRatio: { value: pixelRatio },
      zoom: { value: 1 },
      isSun: { value: body.id === "sun" },
      lightDirection: { value: new Vector3(0, 0, 1) },
    },
    vertexShader: `
      uniform float size;
      uniform float pixelRatio;
      uniform float zoom;
      void main(){
        gl_PointSize=size*pixelRatio*zoom;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader: `
      uniform bool isSun;
      uniform vec3 lightDirection;
      void main(){
        vec2 p=vec2(gl_PointCoord.x*2.0-1.0,1.0-gl_PointCoord.y*2.0);
        float r=length(p);
        if(r>=1.0)discard;
        if(isSun){
          float disc=1.0-smoothstep(0.28,0.33,r);
          float glow=0.48*exp(-r*4.0)*(1.0-smoothstep(0.75,1.0,r));
          vec3 color=mix(vec3(1.0,0.65,0.21),vec3(1.0,0.96,0.76),disc);
          gl_FragColor=vec4(color,min(1.0,disc+glow));
        }else{
          vec3 normal=vec3(p,sqrt(max(0.0,1.0-r*r)));
          float daylight=max(0.0,dot(normal,normalize(lightDirection)));
          float brightness=0.12+0.88*daylight;
          gl_FragColor=vec4(vec3(0.85,0.90,0.96)*brightness,1.0-smoothstep(0.91,1.0,r));
        }
      }
    `,
  });
  const disc = new Points(geometry, material);
  disc.userData.isDisc = true;
  return disc;
}
