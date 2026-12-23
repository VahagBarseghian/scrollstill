/* Only the live figures of the table. The sequence needs none of this. */
const house = document.getElementById('house'), line = document.getElementById('decoded');
house.addEventListener('scrollstill', ({ detail: { decoded, most } }) => {
  const picture = house.querySelector('canvas'); if (!picture) return;
  line.textContent = `${most} images, ${Math.round((most * picture.width * picture.height * 4) / 1048576)}\u00a0MB; at this moment ${decoded}`;
});
