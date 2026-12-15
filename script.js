document.addEventListener('DOMContentLoaded', function() {
    
    // --- CONFIGURATIE ---
    // Google Apps Script URL
    const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzZTLO8e3OQCC6iZBGXCYz8YVLBH23att20npzUiP3uTsDZrq8zc3Xs8hZ9lR3BqNrU7g/exec';
    // Server-side doorgeefluik: voorkomt dat Google-cookies van de bezoeker meegaan
    const PROXY_URL = 'https://vervoersgroep.vercel.app/api/ritten';

    const rittenLijstContainer = document.getElementById('ritten-lijst');
    const vervoerForm = document.getElementById('vervoer-form');
    const successModal = document.getElementById('success-modal');

    // Start de pagina: laad alleen de ritten (geen beheer/edit logica meer)
    laadRitten();

    async function laadRitten(opties) {
        // Met { vers: true } vraagt het doorgeefluik een ongecachte lijst op.
        // Nodig vlak na het plaatsen van een oproep: anders kan de rand van
        // Vercel nog even de oude lijst serveren en lijkt de oproep weg.
        const vers = Boolean(opties && opties.vers);

        // Verberg de lijst en toon een laadmelding
        rittenLijstContainer.style.display = 'none';
        const laadMelding = document.createElement('p');
        laadMelding.id = 'laad-melding';
        laadMelding.textContent = 'Ritten worden geladen...';
        rittenLijstContainer.parentElement.insertBefore(laadMelding, rittenLijstContainer);

        try {
            let data;
            try {
                data = await haalRittenOp(PROXY_URL, vers);
            } catch (proxyError) {
                console.warn('Doorgeefluik niet bereikbaar, val terug op Google:', proxyError);
                data = await haalRittenOp(GOOGLE_SCRIPT_URL);
            }
            // Sorteer op aanmaakdatum (nieuwste eerst)
            data.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            
            // Filter: alleen ritten in de toekomst of max 3 dagen oud
            const vandaag = new Date();
            vandaag.setHours(0, 0, 0, 0);
            
            const activeData = data.filter(rit => {
                if (!rit.vertrekdatum) return false;
                const vertrekDatum = new Date(rit.vertrekdatum);
                const dagenVerschil = (vandaag - vertrekDatum) / (1000 * 60 * 60 * 24);
                // Toon ritten tot 3 dagen na vertrekdatum
                return dagenVerschil <= 3;
            });
            
            // Verdeel de ritten in groepen
            const groepen = { vraag_lift: [], aanbod_lift: [], vraag_transport: [], aanbod_transport: [] };
            activeData.forEach(rit => {
                if(groepen[rit.type]) {
                    groepen[rit.type].push(rit);
                }
            });
            
            renderGroep(groepen.vraag_lift, document.getElementById('vraag_lift_list'));
            renderGroep(groepen.aanbod_lift, document.getElementById('aanbod_lift_list'));
            renderGroep(groepen.vraag_transport, document.getElementById('vraag_transport_list'));
            renderGroep(groepen.aanbod_transport, document.getElementById('aanbod_transport_list'));
            
            // Verwijder laadmelding en toon de lijsten
            const bestaandeMelding = document.getElementById('laad-melding');
            if(bestaandeMelding) bestaandeMelding.remove();
            rittenLijstContainer.style.display = 'block';

        } catch (error) {
            console.error('Fout bij laden:', error);
            const bestaandeMelding = document.getElementById('laad-melding');
            if(bestaandeMelding) {
                bestaandeMelding.style.color = 'red';
                bestaandeMelding.textContent = `Fout: ${error.message}. Probeer de pagina te vernieuwen.`;
            }
        }
    }
    
    async function haalRittenOp(bronUrl, vers) {
        const versParam = vers ? '&verse=1' : '';
        const response = await fetch(`${bronUrl}?timestamp=${new Date().getTime()}${versParam}`);
        if (!response.ok) throw new Error('Kon de data niet ophalen van de server.');

        const result = await response.json();
        if (result.status !== 'success') throw new Error(result.message);

        return result.data;
    }

    // --- Veilig tonen: alles wat bezoekers invullen gaat via textContent, nooit via innerHTML ---
    const TOEGESTANE_LINKS = ['http:', 'https:', 'mailto:', 'tel:'];

    function veiligeHref(url) {
        const t = String(url).trim();
        const m = /^([a-z][a-z0-9+.-]*:)/i.exec(t);
        return m && TOEGESTANE_LINKS.includes(m[1].toLowerCase()) ? t : null;
    }

    function el(tag, tekst, stijl) {
        const e = document.createElement(tag);
        if (tekst !== undefined) e.textContent = tekst;
        if (stijl) e.style.cssText = stijl;
        return e;
    }

    // Tekst met regeleinden naar <br>, zonder HTML te interpreteren
    function voegTekstMetRegeleindenToe(doel, tekst) {
        tekst.split('\n').forEach((regel, i) => {
            if (i > 0) doel.appendChild(document.createElement('br'));
            doel.appendChild(document.createTextNode(regel));
        });
    }

    function veld(label, inhoud) {
        const p = document.createElement('p');
        p.appendChild(el('strong', label + ':'));
        p.appendChild(document.createTextNode(' '));
        if (typeof inhoud === 'string') p.appendChild(document.createTextNode(inhoud));
        else inhoud.forEach(n => p.appendChild(n));
        return p;
    }

    function renderGroep(data, container) {
        if (!container) return;
        container.innerHTML = '';
        
        if (data.length === 0) {
            container.innerHTML = '<p><i>Geen oproepen in deze categorie.</i></p>';
        } else {
            data.forEach(rit => {
                const ritDiv = document.createElement('div');
                ritDiv.className = 'rit-item';
                
                const vertrekDatum = new Date(rit.vertrekdatum).toLocaleDateString('nl-NL');
                
                // --- Tekst verwerking met Limiet en Lees Meer ---
                let detailsRaw = rit.details ? String(rit.details) : 'Geen';
                const detailsNodes = [];
                const maxTekens = 1100;

                if (detailsRaw.length > maxTekens) {
                    const kort = el('span');
                    voegTekstMetRegeleindenToe(kort, detailsRaw.substring(0, maxTekens));
                    kort.appendChild(document.createTextNode('... '));
                    const volledig = el('span');
                    volledig.style.display = 'none';
                    voegTekstMetRegeleindenToe(volledig, detailsRaw);
                    const meer = el('a', '[Lees meer]', 'color:#800000; font-weight:bold; cursor:pointer;');
                    meer.setAttribute('href', 'javascript:void(0)');
                    meer.addEventListener('click', (e) => {
                        e.preventDefault();
                        kort.style.display = 'none';
                        volledig.style.display = 'inline';
                        meer.style.display = 'none';
                    });
                    detailsNodes.push(kort, document.createTextNode(' '), volledig, document.createTextNode(' '), meer);
                } else {
                    const s = el('span');
                    voegTekstMetRegeleindenToe(s, detailsRaw);
                    detailsNodes.push(s);
                }

                const titel = document.createElement('h5');
                titel.textContent = `${rit.van_plaats ?? ''} \u2192 ${rit.naar_plaats ?? ''}`;
                ritDiv.appendChild(titel);
                ritDiv.appendChild(veld('Door', String(rit.naam_oproeper || 'Onbekend')));
                ritDiv.appendChild(veld('Datum', vertrekDatum));
                ritDiv.appendChild(veld('Details', detailsNodes));

                const contact = String(rit.contact_info ?? '');
                const href = veiligeHref('mailto:' + contact);
                let contactNode;
                if (href) {
                    contactNode = el('a', contact);
                    contactNode.setAttribute('href', href);
                } else {
                    contactNode = document.createTextNode(contact);
                }
                ritDiv.appendChild(veld('Contact', [contactNode]));
                container.appendChild(ritDiv);
            });
        }
    }

    // --- FORMULIER VERZENDEN ---
    vervoerForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        
        // Simpele validatie feedback knop
        const submitButton = vervoerForm.querySelector('button[type="submit"]');
        const originalButtonText = submitButton.textContent;
        submitButton.textContent = 'Bezig met plaatsen...';
        submitButton.disabled = true;

        const formData = new FormData(vervoerForm);
        const ritData = Object.fromEntries(formData.entries());
        
        // Genereer basis meta-data
        ritData.id = new Date().getTime().toString();
        ritData.created_at = new Date().toISOString();
        // Edit token wordt niet meer gebruikt voor de user, maar kan intern handig zijn
        ritData.edit_token = crypto.randomUUID(); 
        ritData.action = 'insert'; 

        try {
            // Alleen via het doorgeefluik: terugval zou een dubbele oproep kunnen plaatsen
            const response = await fetch(PROXY_URL, {
                method: 'POST',
                body: JSON.stringify(ritData)
            });
            
            // Check response (Google quirk handling)
            const resultText = await response.text(); 
            let result;
            try {
                 result = JSON.parse(resultText);
            } catch(e) {
                 // Geen JSON? Dan gaan we er even vanuit dat het goed ging
            }

            if (!response.ok) throw new Error('Er is een fout opgetreden bij het versturen.');
            
            // Nieuwe meldingstekst (Fire & Forget)
            document.getElementById('modal-text').innerHTML = `
                <p>Uw oproep is succesvol geplaatst!</p>
                <ul style="text-align:left; margin-top:10px;">
                    <li>Uw bericht staat nu live op de Vervoershub.</li>
                    <li><strong>Let op:</strong> U kunt deze oproep niet meer wijzigen of verwijderen.</li>
                    <li>Het bericht wordt automatisch verwijderd 3 dagen na de vertrekdatum.</li>
                </ul>
            `;
            
            successModal.style.display = 'block';
            vervoerForm.reset();
            
            // Herlaad de lijst op de achtergrond zodat de nieuwe rit zichtbaar is als men op OK klikt
            laadRitten({ vers: true });

        } catch (error) {
            console.error('Fout bij plaatsen:', error);
            alert(`Helaas is er een technische fout opgetreden:\n\n${error.message}`);
        } finally {
            submitButton.textContent = originalButtonText;
            submitButton.disabled = false;
        }
    });

    // Modal knoppen
    document.getElementById('modal-ok-button').addEventListener('click', () => { 
        successModal.style.display = 'none'; 
        // Scroll naar de lijst om het resultaat te zien
        rittenLijstContainer.scrollIntoView({ behavior: 'smooth' });
    });
    
    document.getElementById('modal-new-button').addEventListener('click', () => { 
        successModal.style.display = 'none'; 
        vervoerForm.scrollIntoView({ behavior: 'smooth' });
    });
});

