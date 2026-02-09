document.addEventListener('DOMContentLoaded', () => loadThemes());

function loadThemes() {
    let themes = JSON.parse(localStorage.getItem('themes')) || [];
    let themeSelect = document.getElementById('themeSelect');
    themeSelect.innerHTML = themes.map(theme => `<option value="${theme}">${theme}</option>`).join('');
    loadWords();
}

function addTheme() {
    let theme = prompt('Введіть назву нової теми:');
    if (theme) {
        let themes = JSON.parse(localStorage.getItem('themes')) || [];
        themes.push(theme);
        localStorage.setItem('themes', JSON.stringify(themes));
        loadThemes();
    }
}

function deleteTheme() {
    let themeSelect = document.getElementById('themeSelect');
    let selectedTheme = themeSelect.value;
    if (confirm(`Ви впевнені, що хочете видалити тему "${selectedTheme}"?`)) {
        let themes = JSON.parse(localStorage.getItem('themes')) || [];
        themes = themes.filter(t => t !== selectedTheme);
        localStorage.setItem('themes', JSON.stringify(themes));
        localStorage.removeItem('words_' + selectedTheme);
        loadThemes();
    }
}

function loadWords() {
    let selectedTheme = document.getElementById('themeSelect').value;
    let words = JSON.parse(localStorage.getItem('words_' + selectedTheme)) || [];
    let table = document.getElementById('dictionaryTable');
    table.innerHTML = `<tr><th>№</th><th>Слово</th><th>Транскрипція</th><th>Переклад</th><th>Дія</th></tr>`;
    words.forEach((word, index) => {
        table.innerHTML += `<tr>
            <td>${index + 1}</td>
            <td>${word.word}</td>
            <td>${word.transcription}</td>
            <td>${word.translation}</td>
            <td>
                <button onclick="editWord(${index})">Редагувати</button>
                <button onclick="deleteWord(${index})">Видалити</button>
            </td>
        </tr>`;
    });
}

function addWord() {
    let selectedTheme = document.getElementById('themeSelect').value;
    let word = document.getElementById('word').value.trim();
    let transcription = document.getElementById('transcription').value.trim();
    let translation = document.getElementById('translation').value.trim();
    if (!word || !transcription || !translation) {
        alert('Заповніть усі поля!');
        return;
    }
    let words = JSON.parse(localStorage.getItem('words_' + selectedTheme)) || [];
    words.push({ word, transcription, translation });
    localStorage.setItem('words_' + selectedTheme, JSON.stringify(words));
    document.getElementById('addWordForm').reset();
    loadWords();
}

function editWord(index) {
    let selectedTheme = document.getElementById('themeSelect').value;
    let words = JSON.parse(localStorage.getItem('words_' + selectedTheme)) || [];
    let word = words[index];
    let newWord = prompt('Редагувати слово:', word.word) || word.word;
    let newTranscription = prompt('Редагувати транскрипцію:', word.transcription) || word.transcription;
    let newTranslation = prompt('Редагувати переклад:', word.translation) || word.translation;
    words[index] = { word: newWord, transcription: newTranscription, translation: newTranslation };
    localStorage.setItem('words_' + selectedTheme, JSON.stringify(words));
    loadWords();
}

function deleteWord(index) {
    let selectedTheme = document.getElementById('themeSelect').value;
    let words = JSON.parse(localStorage.getItem('words_' + selectedTheme)) || [];
    words.splice(index, 1);
    localStorage.setItem('words_' + selectedTheme, JSON.stringify(words));
    loadWords();
}
