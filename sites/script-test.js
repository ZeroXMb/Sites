const questions = [
  { q: "1. She ___ to school every day.", a: "goes", options: ["go", "goes", "going", "gone"] },
  { q: "2. I usually ___ lunch at 1 p.m.", a: "have", options: ["having", "has", "have", "had"] },
  { q: "3. He ___ like coffee.", a: "doesn't", options: ["don't", "does", "doesn't", "isn't"] },
  { q: "4. ___ you play the guitar?", a: "Do", options: ["Is", "Do", "Does", "Did"] },
  { q: "5. My father ___ in an office.", a: "works", options: ["work", "worked", "works", "working"] },
  { q: "6. They ___ in London.", a: "live", options: ["lives", "live", "living", "lived"] },
  { q: "7. What time ___ she get up?", a: "does", options: ["do", "did", "does", "is"] },
  { q: "8. He ___ his homework every day.", a: "does", options: ["do", "does", "doing", "did"] },
  { q: "9. We ___ TV in the evening.", a: "watch", options: ["watches", "watch", "watched", "watching"] },
  { q: "10. ___ he play football?", a: "Does", options: ["Do", "Is", "Does", "Has"] },
  { q: "11. My sister ___ like fish.", a: "doesn't", options: ["don't", "does", "isn't", "doesn't"] },
  { q: "12. I ___ tea every morning.", a: "drink", options: ["drinks", "drink", "drank", "drinking"] },
];

const form = document.getElementById("testForm");

questions.forEach((item, index) => {
  const block = document.createElement("div");
  block.className = "question";
  block.innerHTML = `<h3>${item.q}</h3>` +
    item.options.map(opt =>
      `<label><input type="radio" name="q${index}" value="${opt}"> ${opt}</label><br>`
    ).join("");
  form.appendChild(block);
});

function checkAnswers() {
  let score = 0;
  questions.forEach((item, index) => {
    const selected = document.querySelector(`input[name="q${index}"]:checked`);
    if (selected && selected.value === item.a) {
      score++;
    }
  });
  document.getElementById("result").textContent = `Your score: ${score} / ${questions.length}`;
}
