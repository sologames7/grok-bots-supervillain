import SwiftUI
import QGCore

public struct SettingsView: View {
    @Binding var url: String
    @Binding var token: String
    @Binding var intervalMinutes: Double
    var onSave: () -> Void

    public init(
        url: Binding<String>,
        token: Binding<String>,
        intervalMinutes: Binding<Double>,
        onSave: @escaping () -> Void
    ) {
        self._url = url
        self._token = token
        self._intervalMinutes = intervalMinutes
        self.onSave = onSave
    }

    public var body: some View {
        Form {
            Section("Source") {
                TextField("URL du tableau de bord", text: $url)
                    .textFieldStyle(.roundedBorder)
                SecureField("Jeton Bearer (Trousseau)", text: $token)
                    .textFieldStyle(.roundedBorder)
                Text("Laissez l'URL vide pour rester en mode Démo. Le jeton n'est jamais enregistré dans les préférences.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Section("Rafraîchissement") {
                Stepper(value: $intervalMinutes, in: 1...120, step: 1) {
                    Text("Intervalle : \(Int(intervalMinutes)) min")
                }
                Text("Par défaut 10 minutes, avec une tolérance de 60 secondes. Pause en économie d'énergie, écran verrouillé, veille ou hors ligne.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Button("Enregistrer") { onSave() }
        }
        .padding(16)
        .frame(width: 420)
    }
}
