# Strategia di regata

App web che calcola la rotta e i bordi per una regata a vela, da una partenza a un arrivo, con boe e isole da girare.
Il sito pronto è nella cartella `docs`.

**Non basta per navigare:** usare sempre la carta nautica.

## Lavorare al codice

    tar xzf dati-mappa.tgz
    npm install
    npm test
    npm run web     # crea web/, da copiare in docs/

## Dati

- Costa: [GSHHG](https://www.soest.hawaii.edu/pwessel/gshhg/) di P. Wessel e W. H. F. Smith, qui semplificata e divisa in riquadri. Gli autori la distribuiscono con licenza LGPL; il pacchetto da cui è stata presa contiene il testo GPL 2 riportato in `LICENZA-GSHHG.txt`
- Fondali: [EMODnet Bathymetry](https://emodnet.ec.europa.eu/en/bathymetry)
- Nomi dei luoghi: [GeoNames](https://www.geonames.org/), CC BY 4.0
- Mappa: [Leaflet](https://leafletjs.com/), licenza BSD 2-Clause
