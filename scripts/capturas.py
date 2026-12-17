"""Capturas de todas las pantallas para el rediseño (escritorio y móvil).

Uso: arranca la API con una partida de ejemplo (npm run demo && npm run build && npm start)
y ejecuta: python3 scripts/capturas.py [url] [carpeta]   (requiere: pip install playwright && playwright install chromium)
"""
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8080'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'docs/capturas'
PAGES = ['directo', 'buzon', 'plantilla', 'tactica', 'entrenamiento', 'calendario', 'clasificacion',
         'competiciones', 'mercado', 'ojeo', 'cantera', 'cuerpo-tecnico', 'instalaciones', 'finanzas']

with sync_playwright() as p:
    b = p.chromium.launch()
    for name, vp in [('escritorio', {'width': 1366, 'height': 900}), ('movil', {'width': 390, 'height': 844})]:
        pg = b.new_page(viewport=vp)
        pg.goto(URL); pg.wait_for_timeout(1000)
        pg.screenshot(path=f'{OUT}/{name}-partidas.jpg', quality=75, full_page=True)
        # Partida parada en la previa: previa del partido
        pg.locator('a, button', has_text='Demo previa').first.click(); pg.wait_for_timeout(1500)
        pg.evaluate("location.hash='#/previa'"); pg.wait_for_timeout(1400)
        pg.screenshot(path=f'{OUT}/{name}-previa.jpg', quality=75, full_page=True)
        pg.evaluate("localStorage.removeItem('bkball.save')"); pg.goto(URL); pg.wait_for_timeout(1000)
        # Partida con el partido en directo a medias: el resto de pantallas
        pg.locator('a, button', has_text='Demo directo').first.click(); pg.wait_for_timeout(1500)
        for page in PAGES:
            pg.evaluate(f"location.hash='#/{page}'"); pg.wait_for_timeout(1400)
            pg.screenshot(path=f'{OUT}/{name}-{page}.jpg', quality=75, full_page=True)
        pg.evaluate("location.hash='#/tactica'"); pg.wait_for_timeout(1200)
        for tab, slug in [('Ataque', 'ataque'), ('Defensa', 'defensa'), ('Instrucciones individuales', 'instrucciones')]:
            pg.click(f'role=tab[name="{tab}"]'); pg.wait_for_timeout(500)
            pg.screenshot(path=f'{OUT}/{name}-tactica-{slug}.jpg', quality=75, full_page=True)
        pg.evaluate("location.hash='#/plantilla'"); pg.wait_for_timeout(1200)
        pg.locator('a[href^="#/jugador/"]').first.click(); pg.wait_for_timeout(1400)
        pg.screenshot(path=f'{OUT}/{name}-jugador.jpg', quality=75, full_page=True)
        pg.evaluate("location.hash='#/calendario'"); pg.wait_for_timeout(1200)
        game = pg.locator('a[href^="#/partido/"]')
        if game.count():
            game.first.click(); pg.wait_for_timeout(1800)
            pg.screenshot(path=f'{OUT}/{name}-acta-partido.jpg', quality=75, full_page=True)
        club = pg.locator('a[href^="#/club/"]')
        if club.count():
            club.first.click(); pg.wait_for_timeout(1400)
            pg.screenshot(path=f'{OUT}/{name}-club-rival.jpg', quality=75, full_page=True)
        pg.close()
    b.close()
print('Capturas en', OUT)
