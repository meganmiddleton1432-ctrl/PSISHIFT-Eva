Theorem identity : forall P : Prop, P -> P.
Proof.
  intros P HP.
  exact HP.
Qed.