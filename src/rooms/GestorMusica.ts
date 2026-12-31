import type { IMyRoom } from "./IMyRoom.js";
import type { Jugador } from "./schema/MyRoomState.js";

export type VarianteMusica = 1 | 2 | 3 | 4;
export type FaseMusicaPartida = "Inicio" | "Muere1" | "Quedan5" | "Quedan4" | "Quedan3" | "Quedan2";

export class GestorMusica {
    private banderaPrimerMuerto: boolean = true;
    private musicaEventoActiva: boolean = false;
    private varianteSorteada: boolean = false;

    constructor(private sala: IMyRoom) {}

    public sortearEstiloParaPartida(): void {
        const variante = (Math.floor(Math.random() * 4) + 1) as VarianteMusica;
        this.sala.state.varianteMusica = variante;
        this.banderaPrimerMuerto = true;
        this.musicaEventoActiva = false;
        this.varianteSorteada = true;
    }

    public asegurarVarianteSorteada(): void {
        if (!this.varianteSorteada) {
            this.sortearEstiloParaPartida();
        }
    }

    public reproducirSeleccionPersonaje(): void {
        if (this.sala.state.estadoJuego === "Terminado") return;
        this.musicaEventoActiva = false;
        this.emitirPista("seleccionDePersonaje");
    }

    public reproducirEvento(pista: string): void {
        if (this.sala.state.estadoJuego === "Terminado") return;
        this.musicaEventoActiva = true;
        this.emitirPista(pista);
    }

    public reproducirFin(): void {
        this.musicaEventoActiva = false;
        this.emitirPista("fin");
    }

    /**
     * Restaura la música base únicamente si había una música temporal de evento activa
     * (Indios, Tiratachuela, Tormenta, Tiendas), evitando pisar `Muere1` tras un BANG! normal.
     */
    public restaurarTrasEvento(): void {
        if (!this.musicaEventoActiva) return;
        this.musicaEventoActiva = false;
        this.actualizarAutomatica(true);
    }

    public actualizarAutomatica(forzarSobreEvento: boolean = false): void {
        if (this.sala.state.estadoJuego !== "Jugando") return;

        if (forzarSobreEvento) {
            this.musicaEventoActiva = false;
        } else if (this.musicaEventoActiva) {
            return;
        }

        let totalVivos = 0;
        let totalMuertos = 0;

        this.sala.state.jugadores.forEach((j: Jugador) => {
            if (j.esNpc) return;
            if (j.estaVivo) totalVivos++;
            else totalMuertos++;
        });

        if (totalMuertos === 0 && this.banderaPrimerMuerto) {
            this.emitirPista("Inicio");
            return;
        }

        if (this.banderaPrimerMuerto && totalMuertos >= 1) {
            this.banderaPrimerMuerto = false;
            if (totalMuertos === 1) {
                this.emitirPista("Muere1");
                return;
            }
        }

        if (totalVivos > 5) {
            this.emitirPista("Inicio");
        } else if (totalVivos === 5) {
            this.emitirPista("Quedan5");
        } else if (totalVivos === 4) {
            this.emitirPista("Quedan4");
        } else if (totalVivos === 3) {
            this.emitirPista("Quedan3");
        } else if (totalVivos >= 2) {
            this.emitirPista("Quedan2");
        }
    }

    private emitirPista(pista: string): void {
        this.sala.state.pistaMusicaActual = pista;
        this.sala.broadcast("musica", pista);
    }
}
