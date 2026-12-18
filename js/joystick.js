(function () {
    'use strict';

    class VirtualJoystick {
        constructor(container, options = {}) {
            this.container = container;
            this.knob = container ? container.querySelector('.sim-joystick-knob') : null;
            this.deadzone = typeof options.deadzone === 'number' ? options.deadzone : 0.08;
            this.x = 0;
            this.y = 0;
            this.active = false;
            this.pointerId = null;
            this.maxRadius = 38;
            this._bind();
        }

        _bind() {
            if (!this.container) return;

            this.container.addEventListener('touchstart', (e) => {
                e.preventDefault();
            }, { passive: false });

            this.container.addEventListener('contextmenu', (e) => {
                e.preventDefault();
            });

            this.container.addEventListener('touchcancel', () => {
                this.reset();
            });

            this.container.addEventListener('pointerdown', (e) => {
                if (this.pointerId !== null) return;
                e.preventDefault();
                e.stopPropagation();
                this.pointerId = e.pointerId;
                this.active = true;
                this.container.classList.add('is-active');
                try { this.container.setPointerCapture(e.pointerId); } catch (_) {}
                this._updateFromClient(e.clientX, e.clientY);
            });

            this.container.addEventListener('pointermove', (e) => {
                if (e.pointerId !== this.pointerId) return;
                e.preventDefault();
                this._updateFromClient(e.clientX, e.clientY);
            });

            const endHandler = (e) => {
                if (e.pointerId !== this.pointerId) return;
                e.preventDefault();
                try { this.container.releasePointerCapture(e.pointerId); } catch (_) {}
                this.reset();
            };

            this.container.addEventListener('pointerup', endHandler);
            this.container.addEventListener('pointercancel', endHandler);
            window.addEventListener('blur', () => this.reset());
        }

        _updateFromClient(clientX, clientY) {
            const rect = this.container.getBoundingClientRect();
            const cx = rect.left + rect.width * 0.5;
            const cy = rect.top + rect.height * 0.5;
            const radius = Math.max(24, (rect.width * 0.5) - 18);
            this.maxRadius = radius;

            let dx = clientX - cx;
            let dy = clientY - cy;
            const dist = Math.hypot(dx, dy);

            if (dist > radius) {
                const s = radius / dist;
                dx *= s;
                dy *= s;
            }

            if (this.knob) {
                this.knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
            }

            let nx = dx / radius;
            let ny = -dy / radius; // Up = +1, Down = -1
            const mag = Math.hypot(nx, ny);
            if (mag < this.deadzone) {
                this.x = 0;
                this.y = 0;
            } else {
                const scaled = (mag - this.deadzone) / (1 - this.deadzone);
                const k = Math.min(1, scaled) / mag;
                this.x = Math.max(-1, Math.min(1, nx * k));
                this.y = Math.max(-1, Math.min(1, ny * k));
            }
        }

        reset() {
            this.pointerId = null;
            this.active = false;
            this.x = 0;
            this.y = 0;
            if (this.container) this.container.classList.remove('is-active');
            if (this.knob) {
                this.knob.style.transform = 'translate3d(0px, 0px, 0)';
            }
        }
    }

    function initJoystick() {
        const el = document.getElementById('sim-joystick-wrap');
        if (!el) return;
        window.VirtualJoystick = VirtualJoystick;
        window.simJoystick = new VirtualJoystick(el, { deadzone: 0.08 });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initJoystick);
    } else {
        initJoystick();
    }
})();
