# Third-party notices for Open Road

## glsl-studies

`fx.js` adapts parts of two shaders from [gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies):

- `print/lib/07_watercolor_pigment_gathering_at_a_drying_edge.glsl`: the cell hash, value noise and cloud noise, the paper tooth (`pulpHeight`), the paper fibres (`strands`), and the way pigment darkens at an edge and in the valleys of the paper.
- `liquids/lib/14_rain_rings_on_a_pond.glsl`: the loop that drops a spreading, fading ring in each cell of a grid.

Both are used under the MIT License:

```text
MIT License

Copyright (c) 2026 Gökay Aydoğan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
