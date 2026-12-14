import { Button, Card, Empty } from "../components/ui";
import { navigate } from "../router";

export function NotFound() {
  return (
    <Card>
      <Empty icon="explore_off" title="Página não encontrada">
        <p>O endereço não existe ou seu perfil não tem acesso a ele.</p>
        <div className="mt-gutter-md">
          <Button variant="primary" icon="dashboard" onClick={() => navigate("/dashboard")}>
            Ir para o dashboard
          </Button>
        </div>
      </Empty>
    </Card>
  );
}
