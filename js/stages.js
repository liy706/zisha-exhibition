export const FIRING_START = .84;
export const FINISHED_START = .957;

export const STAGES = [
  {id:'ore',from:0,to:.13,at:0,seal:'礦',nav:'Ore',title:'The ore.',label:'MATERIAL STUDY / RAW ORE',detail:'An interpretation of the making process',body:'Before a vessel, a material. A fragment of the earth, carrying the colour and texture that will give the finished pot its character.'},
  {id:'break',from:.13,to:.335,at:.22,seal:'碎',nav:'Fragments',title:'Breaking it down.',label:'MATERIAL STUDY / FRAGMENTS',detail:'From a solid mass to smaller particles',body:'The rock opens into fragments. Crushing and refining reduce it to particles, preparing the material for a different kind of structure.'},
  {id:'clay',from:.335,to:.50,at:.41,seal:'泥',nav:'Clay',title:'Clay, made supple.',label:'MATERIAL STUDY / WORKED CLAY',detail:'Water, time and repeated working',body:'Mixed with water and worked, the particles become a cohesive clay. What was brittle can now yield to the pressure of a hand.'},
  {id:'slab',from:.50,to:.655,at:.60,seal:'圍',nav:'Body',title:'A body takes shape.',label:'FORM STUDY / THE BODY',detail:'A slab, a hollow form, a rounded profile',body:'A sheet of clay is raised and joined into a hollow body. Gradually worked into a rounded profile, it becomes the centre of the vessel.'},
  {id:'join',from:.655,to:.84,at:.73,seal:'合',nav:'Assembly',title:'Parts become a whole.',label:'FORM STUDY / ASSEMBLY',detail:'Body · spout · handle · lid',body:'The spout and handle meet the body; the lid finds its seat. Each part has its own shape, but the balance belongs to the whole.'},
  {id:'fire',from:FIRING_START,to:FINISHED_START,at:.858,seal:'燒',nav:'Firing',title:'Into the kiln.',body:'Once dry, the assembled teapot goes into the kiln. The clay hardens and deepens in colour. When the kiln has cooled, the vessel comes back out.'},
  {id:'finished',from:FINISHED_START,to:1,at:.995,seal:'觀',nav:'Finished vessel',title:'The finished vessel.',body:'After cooling, the unglazed Xi Shi reveals its fine mineral grain. Turn the vessel to see how the surface catches the light.'},
];
export const stageAt = p => STAGES.find(s => p < s.to) || STAGES[STAGES.length-1];
