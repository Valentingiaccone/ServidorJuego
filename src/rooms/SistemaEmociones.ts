import type { IMyRoom } from "./IMyRoom.js";
import type { Jugador } from "./schema/MyRoomState.js";
import { Utilidades } from "./Utilidades.js";

export type TipoEmocion = "" | "feliz" | "triste" | "enojado" | "asustado";

export const NOMBRE_PERSONAJE_ATHENA = "Athena Cykes";
export const LIMITE_DEPRESION = 3;

const SFX_EMOCION: Readonly<Record<Exclude<TipoEmocion, "">, string>> = {
    feliz: "sfxFelicidad",
    enojado: "sfxEnojo",
    triste: "sfxTristeza",
    asustado: "sfxAsustado"
};

export class SistemaEmociones {
    constructor(private sala: IMyRoom) {}

    public hayAthenaViva(): boolean {
        let viva = false;
        this.sala.state.jugadores.forEach((j: Jugador) => {
            if (j.estaVivo && j.personaje === NOMBRE_PERSONAJE_ATHENA) {
                viva = true;
            }
        });
        return viva;
    }

    public esInmuneADepresion(jugador: Jugador | null | undefined): boolean {
        if (!jugador) return false;
        if (jugador.personaje === NOMBRE_PERSONAJE_ATHENA) return true;
        return this.sala.motorEventos
            .obtenerPersonajesActivos(jugador)
            .some((p) => p.nombre === NOMBRE_PERSONAJE_ATHENA);
    }

    /**
     * Activa o desactiva el sistema global según si Athena Cykes está viva
     * y sincroniza la emoción visible de todos los jugadores.
     */
    public sincronizarTodos(): void {
        const activas = this.hayAthenaViva();
        this.sala.state.emocionesActivas = activas;

        this.sala.state.jugadores.forEach((j: Jugador) => {
            if (!j.estaVivo) {
                this.limpiarEstadoJugador(j, true);
                return;
            }
            if (!activas) {
                j.emocion = "";
                return;
            }
            this.recalcularJugador(j, false);
        });
    }

    /**
     * Evalúa la emoción de un jugador respetando la prioridad exacta:
     * 1. Forzado a triste por widgetEnojado (sin cambio de vida ni paso de turno).
     * 2. Perdió vida esta ronda (no sobreescrito por curación ni widgetEnojado) -> enojado.
     * 3. Recibió curación esta ronda (no sobreescrito por daño) -> feliz.
     * 4. 100% de vida (vidas >= vidasMaximas) -> feliz.
     * 5. Exactamente 1 de vida -> asustado.
     * 6. Cualquier otro caso -> triste.
     */
    public recalcularJugador(jugador: Jugador | null | undefined, emitirSfx: boolean = true): TipoEmocion {
        if (!jugador) return "";

        if (!jugador.estaVivo) {
            this.limpiarEstadoJugador(jugador, true);
            return "";
        }

        if (!this.sala.state.emocionesActivas) {
            jugador.emocion = "";
            return "";
        }

        if (this.esInmuneADepresion(jugador) && jugador.depresion !== 0) {
            jugador.depresion = 0;
        }

        let nueva: TipoEmocion;
        if (jugador.emocionForzadoTriste) {
            nueva = "triste";
        } else if (jugador.emocionPerdioVida) {
            nueva = "enojado";
        } else if (jugador.emocionRecibioCuracion) {
            nueva = "feliz";
        } else if (jugador.vidas >= jugador.vidasMaximas) {
            nueva = "feliz";
        } else if (jugador.vidas === 1) {
            nueva = "asustado";
        } else {
            nueva = "triste";
        }

        const anterior = jugador.emocion as TipoEmocion;
        jugador.emocion = nueva;

        if (emitirSfx && anterior !== "" && anterior !== nueva) {
            this.sala.reproducirSfx(SFX_EMOCION[nueva]);
        }

        return nueva;
    }

    public registrarPerdidaVida(jugador: Jugador | null | undefined): void {
        if (!jugador || !jugador.estaVivo || !this.sala.state.emocionesActivas) return;

        jugador.emocionForzadoTriste = false;
        jugador.emocionPerdioVida = true;
        jugador.emocionRecibioCuracion = false;
        this.recalcularJugador(jugador);
    }

    public registrarCuracion(jugador: Jugador | null | undefined): void {
        if (!jugador || !jugador.estaVivo || !this.sala.state.emocionesActivas) return;

        jugador.emocionForzadoTriste = false;
        jugador.emocionPerdioVida = false;
        jugador.emocionRecibioCuracion = true;
        this.recalcularJugador(jugador);
    }

    public registrarCambioVidaManual(jugador: Jugador | null | undefined): void {
        if (!jugador) return;
        jugador.emocionForzadoTriste = false;
        this.recalcularJugador(jugador);
    }

    public forzarTristePorWidget(jugador: Jugador | null | undefined): void {
        if (!jugador || !jugador.estaVivo || !this.sala.state.emocionesActivas) return;

        jugador.emocionForzadoTriste = true;
        jugador.emocionPerdioVida = false;
        jugador.emocionRecibioCuracion = false;
        this.recalcularJugador(jugador);
    }

    /**
     * Suma depresión al jugador. Si alcanza 3, reinicia el contador a 0
     * y le hace perder 1 de vida (cuenta como daño recibido y dispara `enojado`).
     * Devuelve `true` si la depresión efectivamente aumentó.
     */
    public sumarDepresion(
        jugador: Jugador | null | undefined,
        cantidad: number = 1,
        origen: "TURNO" | "WIDGET" = "TURNO"
    ): boolean {
        if (!this.sala.state.emocionesActivas || !jugador || !jugador.estaVivo || cantidad <= 0) {
            return false;
        }

        if (this.esInmuneADepresion(jugador)) {
            jugador.depresion = 0;
            return false;
        }

        const nombre = Utilidades.obtenerNombreVisual(jugador);
        jugador.depresion += cantidad;

        if (jugador.depresion >= LIMITE_DEPRESION) {
            jugador.depresion = 0;
            const prefijo = origen === "WIDGET" ? "💙 Widget (triste): " : "😢 ";
            this.sala.agregarRegistro(
                `${prefijo}¡${nombre} alcanzó ${LIMITE_DEPRESION} de depresión! El contador vuelve a 0 y pierde 1 de vida.`
            );
            this.sala.sistemaCombate.procesarDano(jugador, null, 1, "DEPRESION", {
                ignoraEscudo: true
            });
            return true;
        }

        if (origen === "WIDGET") {
            this.sala.agregarRegistro(
                `💙 Widget (triste): ${nombre} ganó +${cantidad} depresión (${jugador.depresion}/${LIMITE_DEPRESION}).`
            );
        } else {
            this.sala.agregarRegistro(
                `😢 ${nombre} está triste y ganó +${cantidad} depresión (${jugador.depresion}/${LIMITE_DEPRESION}).`
            );
        }
        return true;
    }

    public alIniciarTurno(jugador: Jugador | null | undefined): void {
        if (!this.sala.state.emocionesActivas || !jugador || !jugador.estaVivo) return;

        this.recalcularJugador(jugador);

        let aumento = false;
        if (jugador.emocion === "triste" && !this.esInmuneADepresion(jugador)) {
            aumento = this.sumarDepresion(jugador, 1, "TURNO");
        }

        if (!aumento && jugador.estaVivo && jugador.depresion > 0) {
            jugador.depresion = Math.max(0, jugador.depresion - 1);
            this.sala.agregarRegistro(
                `🌤️ La depresión de ${Utilidades.obtenerNombreVisual(jugador)} bajó a ${jugador.depresion}/${LIMITE_DEPRESION}.`
            );
        }
    }

    public alTerminarTurno(jugador: Jugador | null | undefined): void {
        if (!jugador) return;

        jugador.emocionForzadoTriste = false;
        jugador.emocionPerdioVida = false;
        jugador.emocionRecibioCuracion = false;
        this.recalcularJugador(jugador);
    }

    public alMorirJugador(jugador: Jugador | null | undefined): void {
        if (!jugador) return;

        this.limpiarEstadoJugador(jugador, true);
        this.sincronizarTodos();
    }

    public alRevivirJugador(jugador: Jugador | null | undefined): void {
        if (!jugador) return;

        this.limpiarEstadoJugador(jugador, true);
        this.sincronizarTodos();
    }

    private limpiarEstadoJugador(jugador: Jugador, limpiarDepresion: boolean): void {
        jugador.emocion = "";
        jugador.emocionForzadoTriste = false;
        jugador.emocionPerdioVida = false;
        jugador.emocionRecibioCuracion = false;
        if (limpiarDepresion) {
            jugador.depresion = 0;
        }
    }
}
