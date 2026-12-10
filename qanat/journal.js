// The map screen's knowledge: how each world's rooms are laid out, what to do next, and the errands people gave you.
// A room shows on the map once you have been in it; an errand once you have met the person who has it.

export const WORLDS = {
  desert: {
    title: 'The desert of Qanat',
    groups: [
      { p: 'o', name: 'The desert', cols: 3, rows: 3 },
      { p: 'c', name: 'Inside the giant', cols: 2, rows: 2 },
      { p: 'h', name: "The Givers' Hearth", cols: 1, rows: 2 },
    ],
    // the next step of the main way: [text, room to mark]
    next(F) {
      if (!F.battery) return ['Find Nour beside the great tree, and the makers\' chest she guards.', 'o:1,0'];
      if (!F.pole && !F.wet) return ['The water rises from beneath the giant. Its mouth is east of the plaza.', F.seen?.['c:0,1'] ? 'c:0,0' : 'o:2,0'];
      if (!F.wet) return ['Lever the fallen rib off the gutter with the keepers\' pole.', 'c:1,1'];
      if (!F.filled) return ['Wade into the giant\'s pool.', 'c:1,1'];
      if (!F.wellFull) return ['Go back up to the well of Qanat.', 'o:1,0'];
      if (!F.knowHearth) return ['The tree drank, and stays cold. Ask Nour why.', 'o:1,0'];
      if (!F.hearthOpen) return ['The Givers\' Hearth is in the red rocks south-east of your ship. Wake its door.', 'o:2,2'];
      if (!F.bossDead) return ['Find the spark-stone in the Givers\' Hearth.', F.grille ? 'h:0,0' : 'h:0,1'];
      if (!F.spark) return ['Take the spark-stone from its shelf.', 'h:0,0'];
      if (!F.treeLit) return ['Carry the spark-stone home to the well of Qanat.', 'o:1,0'];
      return ['Go down to your ship. They are waiting for you there.', 'o:1,2'];
    },
    errands: [
      { who: 'teo', name: "Teo's drum", done: F => F.drumBack, hint: F => F.drum ? 'Take it back to Teo at the camps.' : 'The wind rolled it north-west, into a ribcage.', room: F => F.drum ? 'o:1,1' : 'o:0,0' },
      { who: 'oum', name: 'Oum, left behind', done: F => F.oumHome, hint: () => 'Walk her home to the camps, slowly.', room: F => F.fol === 'oum' ? 'o:1,1' : 'o:0,1' },
      { who: 'ilo', name: "Ilo's door", done: F => F.bead, hint: F => F.iloWait ? (F.filled ? 'She is waiting at the skull\'s mouth to hear everything.' : 'She waits at the skull. Go in, then come out and tell her.') : 'She wants to see the skull\'s mouth.', room: F => F.iloWait || F.fol === 'ilo' ? 'o:2,0' : 'o:1,0' },
      { who: 'marrow', name: "Marrow's hoverbike", done: F => F.bike, hint: F => F.filled ? 'Your battery could run it now.' : 'It needs a fuel he never found.', room: () => 'o:2,1' },
      { who: 'heartchest', name: 'The makers\' chest in the dunes', done: F => F.heart1, hint: () => 'Beside the masked head, south-west.', room: () => 'o:0,2' },
    ],
  },
  vael: {
    title: 'Vael, the white country',
    groups: [
      { p: 'v', name: 'Vael', cols: 3, rows: 2 },
      { p: 'a', name: 'The Aerie', cols: 2, rows: 2 },
    ],
    next(F) {
      if (!F.oia1) return ['Someone sits alone at the foot of the lone tower, east of the ship.', 'v:2,1'];
      if (!F.seen?.['a:0,1']) return ['Follow the bird\'s track west, to the white house on the plain.', 'v:0,1'];
      if (!F.eyeOpen) return ['The Hall of Winds: shelter from the gusts, and wake the eye on its gate.', 'a:0,1'];
      if (!F.wings) return ['Something precious rests in the chamber beyond the eye.', 'a:0,0'];
      if (!F.elderMet) return ['Glide across the gulf in the Wing Chamber, to the roost.', 'a:0,0'];
      if (!F.elderCalm) return ['The Elder is afraid of the sky. Ride the wind beside her, when she is frightened.', 'a:1,0'];
      if (!F.birdCame) return ['You know her call now. Ride the wind beside the lone tower up to its balcony.', F.seen?.['v:2,0'] ? 'v:2,0' : 'v:2,1'];
      return ['Oïa is waiting by your ship.', 'v:1,1'];
    },
    errands: [
      { who: 'tam', name: "Tam's game", done: F => F.feather1, hint: () => 'Swing three times where he can see you.', room: () => 'v:1,1' },
      { who: 'senn', name: "Senn's island", done: F => F.feather2, hint: F => F.wings ? 'Glide to the island in the gulf.' : 'The island in the gulf is out of reach on foot.', room: () => 'v:0,0' },
      { who: 'kesh', name: "Kesh's stones", done: F => F.feather3, hint: () => 'Small to tall. A pole would ring them.', room: () => 'v:1,0' },
      { who: 'oia', name: "Oïa's feathers", done: F => F.featherGift, hint: F => `${F.feathers || 0} of 3 white feathers. Bring her all three.`, room: F => (F.feathers || 0) >= 3 ? 'v:2,1' : null },
    ],
  },
};
export function worldOf(room) { return room && (room[0] === 'v' || room[0] === 'a') ? 'vael' : 'desert'; }
