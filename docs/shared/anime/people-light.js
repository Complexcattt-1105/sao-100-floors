// For MeshStandardMaterial; no three.js import. Each frame call setPeopleLight(0 by day .. 1 after dark).
// Keeps people readable in the evening. After dark a face turned away from the lamps gets only the faint sky light, and a
// face turned to them takes on their amber. The scene lights stay as they are: people alone get a low cool fill from the
// side of the viewer and less of the lamp colour. By day the shader skips all of it.
const evening = {value:0};

export const setPeopleLight = amount => { evening.value = amount; };

const fill = `
  if (peopleEvening > 0.) {
    vec3 own = max(diffuseColor.rgb,vec3(.04)), got = outgoingLight/own;
    float power = dot(got,vec3(.3,.55,.15)), least = .23*(.55+.45*max(0.,normal.z));
    got = mix(got,power*vec3(1.03,1.,.95),.45);
    got += vec3(.9,.97,1.12)*(sqrt(power*power+least*least)-power);
    outgoingLight = mix(outgoingLight,got*own,min(1.,peopleEvening));
  }
  #include <opaque_fragment>`;

export function compile(shader) {
  shader.uniforms.peopleEvening = evening;
  shader.fragmentShader = 'uniform float peopleEvening;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',fill);
}

// Monsters have dark coats and no face to light. They get a cool line along their outline, a little of their own colour and
// more of it where it is as bright and warm as their eyes.
const outline = `
  if (peopleEvening > 0.) {
    vec3 own = diffuseColor.rgb;
    float edge = pow(1.-max(dot(normal,normalize(vViewPosition)),0.),3.)*(.45+.55*smoothstep(-.4,.6,normal.y));
    float ember = smoothstep(.18,.5,own.r-own.b)*smoothstep(.3,.6,own.r);
    outgoingLight += min(1.,peopleEvening)*(own*(vec3(.09,.11,.15)+1.1*ember)+vec3(.05,.075,.115)*edge);
  }
  #include <opaque_fragment>`;

function compileBeast(shader) {
  shader.uniforms.peopleEvening = evening;
  shader.fragmentShader = 'uniform float peopleEvening;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',outline);
}

export const lightBeast = material => { if (material.isMeshStandardMaterial) material.onBeforeCompile = compileBeast; };

export function lightPeople(root) {
  root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) o.material.onBeforeCompile = compile; });
}

// The hero the player steers, in a dark place: skin and cloth get a least amount of light of their own colour, so black cloth stays
// black, and the outline catches a cool light on one side and a warm one on the other. Comes from floor 24. Each frame call
// setLeadLight(0 .. 1); at 0 the shader skips it. Use lightLead(root) instead of lightPeople(root) for the heroes.
const leadAmount = {value:0};

export const setLeadLight = amount => { leadAmount.value = amount; };

const lead = `
  if (heroLead > 0.) {
    vec3 own = max(diffuseColor.rgb,vec3(.004));
    float paint = dot(own,vec3(.3,.55,.15)), power = dot(outgoingLight,vec3(.3,.55,.15))/paint, bright = smoothstep(.035,.16,max(own.r,max(own.g,own.b)));
    float want = mix(.36,.72*(1.-.45*smoothstep(.15,.6,paint)),bright)*(.6+.4*max(0.,normal.z));
    float edge = smoothstep(.45,.9,1.-max(dot(normal,normalize(vViewPosition)),0.));
    vec3 lit = outgoingLight+own*vec3(1.,.98,.95)*max(0.,want-power);
    lit += edge*(1.-.7*bright)*mix(vec3(.05,.2,.18),vec3(.3,.19,.07),smoothstep(-.5,.5,normal.x));
    outgoingLight = mix(outgoingLight,lit,heroLead);
  }
  #include <opaque_fragment>`;

function compileLead(shader) {
  compile(shader);
  shader.uniforms.heroLead = leadAmount;
  shader.fragmentShader = 'uniform float heroLead;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',lead);
}

export function lightLead(root) {
  root.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) o.material.onBeforeCompile = compileLead; });
}
