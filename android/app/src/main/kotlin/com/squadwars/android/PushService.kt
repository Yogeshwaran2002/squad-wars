package com.squadwars.android

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class PushService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        // TODO: POST token to backend /api/device/push-token
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // Handle push: squad invite, tournament start, etc.
        val type = message.data["type"] ?: return
        when (type) {
            "squad_invite" -> showSquadInviteNotification(message)
            "tournament_start" -> showTournamentNotification(message)
        }
    }

    private fun showSquadInviteNotification(message: RemoteMessage) {
        // TODO: build notification with Accept/Decline actions
    }

    private fun showTournamentNotification(message: RemoteMessage) {
        // TODO: build notification with deep-link to tournament room
    }
}
