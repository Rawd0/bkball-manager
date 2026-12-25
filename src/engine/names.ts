// Nombres para los jugadores inventados, según el país de cada uno: los que más se repiten entre los nacidos allí en los últimos años.
const w = (s: string) => s.split(' ');

export const NAMES: Record<string, { first: string[]; last: string[] }> = {
  Italia: {
    first: w('Leonardo Francesco Tommaso Edoardo Alessandro Lorenzo Mattia Gabriele Riccardo Andrea Diego Matteo Giuseppe Antonio Federico Giovanni Samuele Pietro Filippo Davide Marco Luca Simone Nicolò Giacomo Michele Emanuele Christian Daniele Stefano Alessio Jacopo Elia Gioele Enrico Vincenzo Salvatore Paolo Roberto Fabio'),
    last: w('Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti Costa Giordano Mancini Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone Longo Gentile Martinelli Vitale Lombardo Serra Coppola Marchetti Parisi Villa Conte Ferraro Ferri Fabbri Bianco Marini Grasso Valentini Messina Sala Gatti Pellegrini Palumbo Sanna Farina Rizzi Monti Cattaneo Morelli Amato Silvestri Mazza Testa Grassi Pellegrino Carbone Giuliani Benedetti Barone Rossetti Caputo Montanari Guerra Palmieri Bernardi Martino Fiore Ferretti Bellini Basile Riva Donati Piras Vitali Battaglia Sartori Neri Costantini Milani Pagano Ruggiero Sorrentino Orlando Negri'),
  },
  Alemania: {
    first: w('Leon Paul Jonas Finn Elias Noah Luis Felix Lukas Ben Maximilian Moritz Jakob Emil Anton Henry Oskar Theo Julian Niklas Tim Jan Philipp David Simon Tom Fabian Johannes Alexander Linus Mats Jannik Lennart Malte Till Erik Tobias Florian Sebastian Benedikt Vincent Konstantin Justus Hannes'),
    last: w('Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Schäfer Koch Bauer Richter Klein Wolf Schröder Neumann Schwarz Zimmermann Braun Krüger Hofmann Hartmann Lange Schmitt Werner Krause Meier Lehmann Schmid Schulze Maier Köhler Herrmann König Walter Mayer Huber Kaiser Fuchs Peters Lang Scholz Möller Weiß Jung Hahn Schubert Vogel Friedrich Keller Günther Frank Berger Winkler Roth Beck Lorenz Baumann Franke Albrecht Schuster Simon Ludwig Böhm Winter Kraus Martin Schumacher Krämer Vogt Stein Jäger Otto Sommer Groß Seidel Heinrich Brandt Haas Schreiber Graf Dietrich Ziegler Kuhn Kühn Pohl Engel Horn Busch Bergmann Thomas Voigt Sauer Arnold Pfeiffer'),
  },
  Francia: {
    first: w('Gabriel Léo Raphaël Louis Lucas Hugo Jules Adam Arthur Nathan Maël Paul Ethan Noah Tom Théo Sacha Mathis Enzo Timéo Gabin Antoine Maxime Clément Alexandre Baptiste Valentin Quentin Romain Thomas Kévin Yanis Ilan Mohamed Ismaël Mamadou Ibrahim Moussa Axel Bastien Florian Victor Simon Rayan Kylian Evan Loïc'),
    last: w('Martin Bernard Thomas Petit Robert Richard Durand Dubois Moreau Laurent Simon Michel Lefebvre Leroy Roux David Bertrand Morel Fournier Girard Bonnet Dupont Lambert Fontaine Rousseau Vincent Muller Lefèvre Faure André Mercier Blanc Guérin Boyer Garnier Chevalier François Legrand Gauthier Garcia Perrin Robin Clément Morin Nicolas Henry Roussel Mathieu Gautier Masson Marchand Duval Denis Dumont Marie Lemaire Noël Meyer Dufour Meunier Brun Blanchard Giraud Joly Rivière Lucas Brunet Gaillard Barbier Arnaud Martinez Gérard Renard Roche Schmitt Roy Leroux Colin Vidal Caron Picard Diallo Traoré Coulibaly Diarra Koné Camara Cissé Ndiaye Konaté Sissoko Keita Touré Fofana Bamba Mendy'),
  },
  Grecia: {
    first: w('Giorgos Dimitris Konstantinos Ioannis Nikos Panagiotis Christos Vasilis Athanasios Michalis Evangelos Spyros Andreas Anastasios Stefanos Alexandros Theodoros Apostolos Antonis Ilias Stavros Lefteris Petros Marios Aris Kyriakos Fotis Sotiris Grigoris Manolis Tasos Thomas Orestis Charalampos Pavlos Filippos Thanasis Lampros Iasonas Achilleas'),
    last: w('Papadopoulos Vlachos Angelopoulos Nikolaidis Georgiou Petrou Dimitriadis Papadakis Panagiotopoulos Papageorgiou Karagiannis Antoniou Makris Papanikolaou Oikonomou Alexiou Konstantinou Ioannidis Christodoulou Pappas Vasileiou Theodorou Karamanlis Athanasiou Kostopoulos Sotiropoulos Mavridis Lazaridis Anagnostou Samaras Zafeiriou Kyriakou Tsoukalas Karras Michailidis Raptis Stathopoulos Galanis Kotsis Katsaros Xenos Lekkas Manos Triantafyllou Koutras Spanos Bakas Zervas Tzanis Fotiou Gkikas Rallis Doukas Kontos Mantas Liakos Markou Sarris Tsakalidis Roussos Vergis Kalogeropoulos Diamantis Zacharias Kouros Terzis Gavras Mitsou Kazakos Arvanitis Hatzis Tsironis Kalfas Douvas Psaros'),
  },
  Turquía: {
    first: w('Yusuf Mustafa Mehmet Ahmet Emir Ömer Ali Eymen Kerem Berk Mert Can Burak Emre Furkan Kaan Arda Efe Yiğit Batuhan Onur Doğukan Oğuzhan Tolga Serkan Barış Umut Deniz Ege Alperen Cem Berkay Enes Halil İbrahim Hüseyin Hasan Murat Sinan Tarık Utku Volkan Sarp Atakan Görkem Polat Kerim Selim'),
    last: w('Yılmaz Kaya Demir Şahin Çelik Yıldız Yıldırım Öztürk Aydın Özdemir Arslan Doğan Kılıç Aslan Çetin Kara Koç Kurt Özkan Şimşek Polat Korkmaz Özcan Çakır Erdoğan Yavuz Can Acar Şen Aktaş Güler Yalçın Güneş Bozkurt Bulut Keskin Ünal Turan Gül Özer Işık Kaplan Avcı Sarı Tekin Taş Köse Yüksel Ateş Aksoy Uçar Türk Demirci Duman Karaca Kahraman Coşkun Uysal Toprak Tunç Güven Bayram Özgür Erol Sezer Şeker Tuna Akın Kocabaş Altun Bakır Balcı Soylu Ekinci Durmaz Çoban Eren Gündüz Erdem Uzun Alkan Kalkan Tan'),
  },
  'Estados Unidos': {
    first: w('Marcus Jalen Tyler Brandon Isaiah Jordan Malik Trey Darius Cameron Justin Devin Anthony Elijah Xavier Tyrese Bryce Aaron Josh Chris Andre DeShawn Keyshawn Terrence Jaylen Kendall Marquis Donovan Trevon Quincy Kobe Zach Ethan Caleb Austin Cody Dylan Grant Hunter Mason Nate Corey Derrick Jared Khalil Lamar Miles Reggie Travis Troy'),
    last: w('Williams Johnson Smith Brown Jones Davis Miller Wilson Moore Taylor Anderson Thomas Jackson White Harris Martin Thompson Robinson Clark Lewis Walker Hall Allen Young King Wright Scott Green Baker Adams Nelson Carter Mitchell Roberts Turner Phillips Campbell Parker Evans Edwards Collins Stewart Morris Rogers Reed Cook Morgan Bell Murphy Bailey Cooper Richardson Cox Howard Ward Peterson Gray James Watson Brooks Kelly Sanders Price Bennett Wood Barnes Ross Henderson Coleman Jenkins Perry Powell Patterson Hughes Washington Butler Simmons Foster Bryant Russell Griffin Hayes Myers Ford Hamilton Graham Sullivan Wallace Woods Cole West Owens Reynolds Fisher Ellis Harrison Gibson McDonald Marshall Murray Freeman Wells Webb Simpson Tucker Porter Hicks Crawford Boyd Mason Kennedy Warren Dixon Burns Gordon Shaw Holmes Rice Robertson Hunt Black Daniels Palmer Mills Grant Knight Ferguson Stone Hawkins Dunn Perkins Hudson Spencer Gardner Payne Pierce Berry Matthews Wagner Willis Ray Watkins Carroll Duncan Snyder Hart Cunningham Bradley Lane Andrews Harper Fox Riley Armstrong Weaver Greene Lawrence Elliott Sims Austin Peters Franklin Lawson Fields Ryan Carr Wheeler Chapman Oliver Montgomery Richards Williamson Banks Bishop Morrison Little Burke Gibbs Malone Tate Glover Vaughn Barker Moody Pope Booker Benton Logan Baldwin Curry Bridges Poole Bowers'),
  },
  Serbia: {
    first: w('Nikola Luka Stefan Marko Aleksa Vuk Filip Lazar Uroš Miloš Nemanja Ognjen Dušan Vasilije Bogdan Petar Mihajlo Pavle Andrija Danilo Jovan Strahinja Veljko Ilija Matija Dejan Branislav Aleksandar'),
    last: w('Jovanović Petrović Nikolić Marković Đorđević Stojanović Ilić Stanković Pavlović Milošević Popović Lazić Ristić Savić Todorović Kostić Simić Mitrović Vasić Radovanović Tomić Kovačević Živković Vuković Obradović Stefanović Aleksić Janković Lukić Filipović Stojković Bogdanović Đukić Mladenović Milovanović Perić Jokić Antić Marinković Blagojević'),
  },
  Croacia: {
    first: w('Luka Ivan Marko Josip Filip Mateo Ante Karlo Toni Roko Dino Mario Domagoj Bruno Tomislav Matija Duje Leon Jakov Borna Krešimir Lovro'),
    last: w('Horvat Kovačević Babić Marić Jurić Novak Kovačić Knežević Vuković Marković Matić Petrović Tomić Pavlović Kovač Božić Blažević Grgić Pavić Radić Perić Filipović Šarić Lovrić Vidović Perković Popović Bošnjak Jukić Barišić Žižić Bilan'),
  },
  Eslovenia: {
    first: w('Luka Jan Žiga Nejc Jaka Matic Gregor Klemen Miha Tilen Aljaž Rok Žan Blaž Domen Jure Urban Tadej'),
    last: w('Novak Horvat Kovačič Krajnc Zupančič Potočnik Kovač Mlakar Vidmar Kos Golob Turk Kralj Božič Korošec Bizjak Zupan Hribar Kotnik Kavčič Rozman Petek'),
  },
  Lituania: {
    first: w('Mantas Lukas Jonas Domantas Tomas Rokas Marius Paulius Ignas Edgaras Arnas Karolis Gytis Matas Dovydas Kristupas Titas Ąžuolas Augustas Laurynas Tadas Žygimantas'),
    last: w('Kazlauskas Petrauskas Jankauskas Stankevičius Vasiliauskas Žukauskas Butkus Paulauskas Urbonas Kavaliauskas Navickas Ramanauskas Balčiūnas Gudaitis Sabaitis Mockus Rimkus Lukošius Jokubaitis Radzevičius Bendžius Sirutis Kulikauskas Dimša'),
  },
  Letonia: {
    first: w('Artūrs Rihards Kristers Mārtiņš Roberts Dāvis Jānis Edgars Andrejs Klāvs Toms Rodions Ingus Aigars'),
    last: w('Bērziņš Kalniņš Ozoliņš Jansons Liepiņš Krūmiņš Balodis Eglītis Zariņš Pētersons Vītols Kļaviņš Šmits Mednis Strautiņš Grazulis'),
  },
  España: {
    first: w('Pablo Hugo Daniel Alejandro Álvaro Adrián Marc Sergio Jaime Pau Iker Unai Diego Carlos Rubén Víctor Gonzalo Javier Miguel Jordi'),
    last: w('García Martínez López Sánchez Pérez Gómez Jiménez Ruiz Hernández Díaz Moreno Álvarez Romero Alonso Navarro Torres Vázquez Serrano Molina Ortega Vidal Ferrer Soler Iglesias'),
  },
  Nigeria: {
    first: w('Emmanuel Chidi David Samuel Obinna Michael Daniel Ikenna Chukwuemeka Tobi Femi Victor Uche Emeka Kelechi Precious'),
    last: w('Okafor Okoro Nwosu Eze Okonkwo Obi Adeyemi Balogun Ibrahim Musa Onyekachi Udoh Ogbonna Nnaji Achiuwa Chukwu Onuoha'),
  },
  Senegal: {
    first: w('Moussa Amadou Mamadou Ibrahima Cheikh Ousmane Babacar Abdoulaye Modou Assane Pape El-Hadji'),
    last: w('Diop Ndiaye Fall Sow Faye Gueye Sarr Ba Seck Diallo Cissé Niang Mbaye Thiam Sy Diouf'),
  },
  Canadá: {
    first: w('Liam Noah Ethan Nathan Owen Mathieu Tyler Kyle Jamal Shai Andrew Kevin Aaron Dalano Jackson Emanuel'),
    last: w('Tremblay Campbell MacDonald Singh Roy Gagnon Bouchard Murray Fraser Morin Clarke Reid Stewart Bennett Alexander Powell'),
  },
  Australia: {
    first: w('Jack Oliver Lachlan Cooper Joshua Mitch Will Matthew Harry Nathan Dante Isaac Angus Jock'),
    last: w('Mitchell Walker Cooks Harris McVeigh Bennett Sullivan Kerr Webster Magnay White Travers Froling Reath'),
  },
  Bélgica: { first: w('Lucas Arthur Louis Emmanuel Vincent Kevin Jonas Sander Thibaut Maxime'), last: w('Peeters Janssens Maes Jacobs Willems Claes Goossens Wouters Lecomte Gillet Bako Tabu') },
  Polonia: { first: w('Jakub Szymon Jan Filip Kacper Mateusz Michał Aleksander Igor Tomasz'), last: w('Nowak Kowalski Wiśniewski Wójcik Kowalczyk Kamiński Lewandowski Zieliński Szymański Woźniak Dąbrowski Sokołowski') },
};

/** Países de los jugadores que llegan de fuera, con su frecuencia en las ligas europeas */
export const IMPORTS_EXT: [string, number][] = [['Estados Unidos', 78], ['Serbia', 6], ['Canadá', 5], ['Nigeria', 4], ['Senegal', 4], ['Australia', 3]];
export const IMPORTS_EU: [string, number][] = [['Lituania', 18], ['Croacia', 14], ['Francia', 13], ['Eslovenia', 10], ['Letonia', 9], ['Alemania', 8], ['Italia', 7], ['España', 7], ['Grecia', 6], ['Polonia', 5], ['Bélgica', 3]];
