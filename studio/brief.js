// What an agent is asked, whoever runs it: Claude Code or Codex on your own machine, or an API from the hosted page. how
// says what each step is called there. The first time it gets the whole brief; after that it is the same conversation.

// What the log says of a stretch of thinking and of tokens, so that both versions of the studio say it the same way.
const count = (n) => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10000 ? 1 : 0)}k`);
export const thinking = (tokens) => ({ kind: 'live', text: tokens ? `Thinking, about ${count(tokens)} tokens so far` : 'Thinking' });
export const thought = (since, text) => { const s = Math.round((Date.now() - since) / 1000), said = text?.trim(); if (said && s < 2) return [{ kind: 'say', text: said }]; return said || s >= 5 ? [{ kind: 'think', text: `Thought for ${s < 90 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`}`, ...(said && { detail: said }) }] : []; };
export const spent = (read, wrote) => `read ${count(read)} tokens, wrote ${count(wrote)}`;

// How long it may think. Shapes come from measuring, so more thought buys less here than another look does.
export const EFFORT = { quick: 'low', balanced: 'medium', careful: 'high' };

export function brief({ prompt, images = [], again, care = 'balanced', drawn, how }) {
  const quick = care === 'quick', looks = `${{ quick: 'Be quick: at most two rounds of looking and fixing the biggest fault.', balanced: 'Look, then fix everything you saw in one go, for up to four rounds. Stop as soon as it is right: small things that nobody would notice are not worth a round.', careful: 'Look, fix what is wrong and look again, for up to eight rounds. After the whole is right, go over the parts one at a time.' }[care]} Every round costs the user time and money, so in each one make all the edits together and run the checks you need side by side, in one message.`;
  const seen = images.length ? `
Pictures from the user, ${how.where}: ${images.join(', ')}. ${how.pictures}${drawn ? ` ${drawn} is what they drew in the studio. Its shapes, sizes, places and colours are what they want: make that thing properly in 3D, and read a wobbly line as the smooth one they meant.` : ''}
Make what is in the picture and match its shapes. Work from measurements, not from a feeling for it:
- ${how.plan(images.at(-1))} ${how.last}
- ${how.list} at the top of scene.js: every part you can see, with its middle, width and height in those units, its tilt, its colour, and which part is in front of which. Count things: fingers, toes, spots, petals. Then model at those numbers, with the subject standing on y = 0 and x = 0 where the grid says.
- ${how.check} It also says where clay is missing or too much. Correct by the distance that you read from the grid.${!quick ? `
- Aim for outlines that agree over 90% on a plain background. Then ${how.zoom} on the face, then on the hands and each marking, and fix what differs in place, size, tilt or number.` : ''}
- The pose at t = 0 is the one in the picture, seen from the front (z toward the camera). The motion starts and ends there and stays small enough to keep the likeness.
- Add nothing that is not in the picture or the request: a plain ground and backdrop, no extra props.
For people and characters keep to what the skill says under "When the user gives a picture".
` : '';
  const acts = `- Animations: the scene's own loop is one. When the user asks for another animation (a wave, a jump, a dance), keep the loop and every animation that is there, and add it under a short lowercase name: its length in meta, meta.actions = { jump: 2 }, and how it goes in what build() returns, actions: { jump(t) { ... } }. Everything stands as at t = 0 of the loop before each frame of it, so set only what moves, and end where it began. Give joints groups with their origin at the joint, so arms, legs and head can turn. Animate as clay: anticipate, overshoot, settle, squash about the feet. ${how.act ?? 'Look at two or three moments of it before you finish: for that only, let update(t) call it, then put update back.'} If they ask to change the loop itself, change the loop.`;
  const form = `- ${images.length ? 'Then check' : 'Before you model, list the real parts of each thing with their sizes against each other (a head is so many eyes wide, a leg so long), and what makes its outline unmistakable. Model those, not a general blob. Check'} the form all round with: ${how.turn}. Nothing may be flat, float, or stick through.
- Shapes: blend a part from several primitives where its outline changes, taper limbs, and give small parts a detail of 100 to 200 so that edges stay crisp. Keep lumps at 0.3 to 0.5 and dents low on faces and small parts, or they lose their shape.
- ${how.edit}
${acts}`;
  // A long think is a blank page to whoever is watching, and a look at the clay settles more than working it out does.
  const soon = 'The user is watching and sees nothing while you think. First say in one sentence what you are going to do. Then don\'t work everything out in your head: save a rough version soon, look at it, and refine from what you see, with a short sentence before each round.';
  if (again) return `The user looked at the clay and says:\n\n${prompt}\n${seen}\nChange scene.js to match and leave everything they did not mention as it is.\n${form}\n${soon}\n${looks} Then say in one or two plain sentences what you changed.\n`;
  return `Make a clay scene for somebody who is watching in the claymation studio. They asked for:\n\n${prompt || 'Make what is in the picture.'}\n${seen}
${how.read}

- ${how.write}, as one self-contained module with no imports. Write a first complete version early: the user sees every version that you save.
- It is a loop of 3 to 6 seconds, meta.size [1280, 960], and build() returns resize as well as update. Leave air round the subject: it fills about three quarters of the height.
- The user can pick things up and throw them about. Give each character and each loose thing one THREE.Group of its own, with a name, added straight to the scene. Name the ground, the walls and anything that must stay put "ground" or "set-...".
${form}
- Take a still of the finished framing with: ${how.look}
- ${soon}
- ${looks}
- Don't ask questions: nobody can answer until you are done.

When it is good, say in one or two plain sentences what you made.
`;
}
