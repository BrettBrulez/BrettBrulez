# Open vragen – DataGate

## Vraag 1: Waar komt REST vandaan?

REST staat voor Representational State Transfer. De term werd bedacht door Roy Thomas Fielding. Hij beschreef REST in 2000 in zijn doctoraatsthesis *Architectural Styles and the Design of Network-based Software Architectures*.

Drie beperkingen van REST die ik herken in mijn eigen project zijn:

- **Client-server:** mijn Angular-frontend en Express-backend zijn van elkaar gescheiden. Angular toont de gegevens en verwerkt de invoer van de gebruiker. De backend controleert de aanvragen en communiceert met de MySQL-database.
- **Stateless:** bij beveiligde requests stuurt de browser telkens een cookie met het JWT mee. De backend controleert dit token bij iedere request en hoeft geen aparte gebruikerssessie bij te houden.
- **Cache:** de API geeft met `Cache-Control: no-store` aan dat antwoorden niet opgeslagen mogen worden in de cache. Dit is belangrijk omdat mijn applicatie persoonlijke gegevens en toegangsrechten bevat.

Voor dit project zou ik persoonlijk bij REST blijven. Met GraphQL zou ik bijvoorbeeld in één request de gegevens van een badgeowner, zijn bedrijf en zijn zaalrechten kunnen ophalen. Dat lijkt mij handig bij grotere projecten. Voor mijn huidige applicatie zijn de REST-endpoints echter duidelijk en gemakkelijk te testen met Insomnia. Ik denk dat GraphQL hier vooral extra complexiteit zou toevoegen.

**Bron:** [Roy Thomas Fielding (2000) – Doctoraatsthesis, hoofdstuk 5: REST](https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm)

## Vraag 2: Methodes en statuscodes

De HTTP-methodes GET, HEAD, OPTIONS en TRACE zijn safe. Dit betekent dat ze bedoeld zijn om informatie op te vragen zonder de gegevens op de server te wijzigen.

GET, HEAD, OPTIONS, TRACE, PUT en DELETE zijn idempotent. Dat betekent dat dezelfde request meerdere keren uitvoeren uiteindelijk hetzelfde bedoelde effect heeft als die request één keer uitvoeren. POST en PATCH zijn niet standaard idempotent.

Een voorbeeld uit mijn eigen API is `DELETE /api/users/:id`. Wanneer een superadmin een bestaande badgeowner verwijdert, geeft de API statuscode 204 terug. Bij een tweede identieke request krijgt hij een 404, omdat de gebruiker niet meer bestaat. Hoewel de antwoorden verschillen, blijft het eindresultaat hetzelfde: de gebruiker is verwijderd.

De verschillende statuscodes komen in mijn applicatie als volgt voor:

- **401 Unauthorized:** iemand probeert gebruikers op te halen zonder een geldige inlogcookie.
- **403 Forbidden:** een ingelogde securitymedewerker probeert een badgeowner aan te maken, terwijl zijn rol dit niet toestaat.
- **200 OK:** het ophalen van gebruikers via GET is gelukt.
- **201 Created:** een nieuwe badgeowner is succesvol aangemaakt via POST.
- **204 No Content:** een gebruiker is succesvol verwijderd en de server stuurt geen body terug.

Dankzij deze statuscodes weet de frontend of een request gelukt is en kan hij bij fouten een gepaste melding tonen.

**Bron:** [RFC 9110 (2022) – HTTP Semantics, hoofdstukken 9 en 15](https://www.rfc-editor.org/rfc/rfc9110.html)

## Vraag 3: CORS

CORS staat voor Cross-Origin Resource Sharing. Het bepaalt onder welke voorwaarden een browser requests naar een andere origin toestaat. Een origin bestaat uit het protocol, de hostnaam en de poort.

Mijn Angular-app draait op `localhost:4200` en mijn Express-API op `localhost:3000`. Hoewel beide op dezelfde computer draaien, ziet de browser ze door het verschil in poort als verschillende origins. Insomnia heeft hier geen last van omdat het de CORS-regels van browsers niet toepast.

Een preflight-request is een OPTIONS-request die de browser vooraf verstuurt. Bij een PATCH met een Authorization-header gebeurt dit omdat zowel die methode als die header buiten de voorwaarden van een eenvoudige CORS-request vallen. De browser controleert eerst of de server de origin, methode en headers toestaat.

Er zijn twee mogelijke oplossingen tijdens de ontwikkeling. De eerste is CORS instellen in Express en de Angular-origin toelaten. Dit is de aanpak die ik momenteel gebruik. Omdat mijn applicatie met cookies werkt, laat ik ook credentials toe. Mijn wijzigende requests bevatten bovendien een CSRF-header.

De tweede oplossing is een Angular-proxy die de requests doorstuurt naar Express. Als de frontend en backend later dezelfde origin gebruiken, zou ik tijdens de ontwikkeling voor de proxy kiezen. Zo kan ik relatieve API-URL's gebruiken en zijn er in productie geen cross-origin requests nodig.

**Bronnen:**

- [MDN Web Docs – Cross-Origin Resource Sharing (CORS)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)
- [Angular – Serving Angular apps for development](https://angular.dev/tools/cli/serve)

## Vraag 4: Waar bewaar je het token?

OWASP raadt af om tokens die gebruikt worden voor authenticatie in localStorage te bewaren. JavaScript kan namelijk de gegevens in localStorage uitlezen.

Een risico hierbij is XSS, wat staat voor Cross-Site Scripting. Bij deze aanval slaagt iemand erin om ongewenste JavaScript-code uit te voeren binnen de website. Die code kan een opgeslagen JWT uitlezen en doorsturen naar de aanvaller. Zolang het token geldig is, kan de aanvaller mogelijk requests uitvoeren alsof hij de ingelogde gebruiker is. Bij een applicatie voor toegangsbadges kan dit bijvoorbeeld leiden tot ongewenste toegang tot persoonsgegevens of badgebeheer.

Een alternatief is het JWT bewaren in een HttpOnly-cookie. JavaScript kan de cookie dan niet rechtstreeks uitlezen. Dit maakt het stelen van het token via XSS moeilijker, maar voorkomt niet alle gevolgen van een XSS-aanval.

Cookies brengen wel een ander risico mee, namelijk CSRF (Cross-Site Request Forgery). Hierbij probeert een aanvaller de browser van een ingelogde gebruiker ongewenste requests te laten uitvoeren, omdat de browser in bepaalde situaties automatisch cookies meestuurt.

In mijn eigen applicatie gebruik ik een HttpOnly-cookie met SameSite ingesteld op `lax`. De backend vereist bij wijzigende requests ook de header `X-CSRF-Protection` en controleert een aanwezige Origin-header. In productie wordt bovendien het Secure-attribuut geactiveerd, zodat de cookie alleen via HTTPS wordt verstuurd.

**Bronnen:**

- [OWASP – HTML5 Security Cheat Sheet, Local Storage](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html#local-storage)
- [OWASP – Cross-Site Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
