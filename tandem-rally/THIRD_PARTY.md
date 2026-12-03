# Notes on sources for Tandem Rally

## doldecomp/mkdd

The rigid-body part of `physics.js` was written after reading the kart body
solver in the community decompilation of Mario Kart: Double Dash
([doldecomp/mkdd](https://github.com/doldecomp/mkdd), mainly
`src/Yamamoto/kartBody.cpp` and `src/Yamamoto/kartBodyStrat.cpp`).

What carried over is the structure of the model: a box-shaped rigid body with box
inertia, forces and torques accumulated per frame, Euler's equations with a
midpoint step, state-dependent gravity, corner contacts resolved with a
penetration impulse plus Coulomb friction through the contact mass matrix, a
spring-and-damper wall push, angular-velocity caps, and kart-to-kart bumps
scaled by weight ratio. It was reimplemented from scratch in JavaScript, in
metres and seconds. No code, data, tuning tables, names, art, audio or track
designs from the game are used. The per-kart tuning values live in the game's
disc files, which the decomp does not contain, so all numbers here are our own.

When this was written the decomp's driving functions (drift, mini-turbo,
cornering, speed control) were still empty stubs, so that layer is original,
modelled on common kart-racer mechanics.

Three.js is loaded from jsDelivr under the MIT License.
