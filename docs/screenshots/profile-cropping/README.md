The actual profile components and react-easy-crop run in an interactive local fixture, using the project Tailwind stylesheet. Test images are colored panels rather than account photos. Dashboard navigation is omitted and Next Image is represented by an ordinary image. A local submit handler inspects FormData and decoded pixels; it never uploads to storage or changes a profile.

- [Crop at 320 px](crop-320.jpg)
- [Crop at 390 px](crop-390.jpg)
- [Crop at 768 px](crop-768.jpg)
- [Confirmed crops in both fields at 390 px](crop-confirmed-390.jpg)

Verified mouse drag, zoom, arrow-key positioning, keyboard plus/minus zoom without a visible slider, confirmation, cancellation by button and Escape, focus restoration, undo, corrupt-image rejection, and independent landscape/portrait uploads. A zoomed landscape crop submitted a 181×181 JPEG containing only the selected green region; a portrait crop submitted a 512×512 JPEG. Cancellation and undo produced no image files in FormData. Confirmation of a corrupt image remained disabled.
