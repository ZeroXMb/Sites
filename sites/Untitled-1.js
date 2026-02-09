<script>
// Обробка переходу на сторінку реєстрації
document.querySelector('.dont-have-an-account a')?.addEventListener('click', function (e) {
    e.preventDefault();
    window.location.href = 'regist1.html'; // Шлях до сторінки реєстрації
});

// Обробка переходу на сторінку входу зі сторінки реєстрації
document.querySelector('p.dont-have-an-account a')?.textContent.includes('Login') &&
document.querySelector('p.dont-have-an-account a')?.addEventListener('click', function (e) {
    e.preventDefault();
    window.location.href = 'logn1.html'; // Шлях до сторінки входу
});

// Обробка переходу на сторінку відновлення пароля
document.querySelector('.forgot-password')?.addEventListener('click', function (e) {
    e.preventDefault();
    window.location.href = 'vern1.html'; // Шлях до сторінки відновлення
});

// Обробка повернення до входу зі сторінки відновлення
document.querySelector('p.dont-have-an-account a')?.textContent.includes('Login') &&
document.querySelector('p.dont-have-an-account a')?.addEventListener('click', function (e) {
    e.preventDefault();
    window.location.href = 'logn1.html';
});
</script>
